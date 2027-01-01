import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnvFiles() {
  for (const filename of ['.env.local', '.env']) {
    const envPath = path.join(process.cwd(), filename);
    if (!fs.existsSync(envPath)) continue;
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

loadEnvFiles();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !anonKey || !serviceKey) {
  console.error('Missing Supabase URL, anon/publishable key, or service role key.');
  process.exit(1);
}

const anon = createClient(supabaseUrl, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  // 1. SQL RLS tests: anon must NOT read private/internal tables or mutate orders/stock directly
  const restrictedTables = [
    'profiles',
    'orders',
    'order_items',
    'carts',
    'cart_items',
    'inventory_movements',
    'admin_audit_logs',
    'contact_messages',
    'newsletter_subscribers',
    'newsletter_confirm_tokens',
  ];

  for (const table of restrictedTables) {
    const { data, error } = await anon.from(table).select('*').limit(1);
    const blockedOrEmpty = Boolean(error) || (Array.isArray(data) && data.length === 0);
    assert.equal(
      blockedOrEmpty,
      true,
      `RLS breach: anon should not receive rows from public.${table}`,
    );
  }

  // Anon must also be denied executing inventory decrement RPC directly
  const anonRpc = await anon.rpc('decrement_variant_stock', {
    p_variant_id: '00000000-0000-0000-0000-000000000000',
    p_qty: 1,
    p_reason: 'rls_probe',
    p_reference: 'rls_probe',
  });
  assert.ok(anonRpc.error, 'RLS/privilege breach: anon must not execute decrement_variant_stock');
  console.log(`PASS sql_rls_checks tables=${restrictedTables.length} rpc_blocked=true`);

  // 2. Direct Postgres atomic oversell test on decrement_variant_stock
  const stamp = Date.now();
  const slug = `sql-oversell-${stamp}-${crypto.randomUUID().slice(0, 6)}`;
  let productId = null;
  let variantId = null;

  try {
    const { data: product, error: prodErr } = await admin
      .from('products')
      .insert({
        name: `SQL Oversell Test ${stamp}`,
        slug,
        brand: 'MIVESSORA',
        category: 'Skincare',
        base_price: 500,
        is_active: true,
      })
      .select('id')
      .single();
    assert.ifError(prodErr);
    productId = product.id;

    const { data: variant, error: varErr } = await admin
      .from('product_variants')
      .insert({
        product_id: productId,
        sku: `SQL-OS-${stamp}`,
        size: '50ml',
        price: 500,
        inventory_count: 1,
        stock_quantity: 1,
        reserved_quantity: 0,
        low_stock_threshold: 2,
        is_available: true,
      })
      .select('id')
      .single();
    assert.ifError(varErr);
    variantId = variant.id;

    const concurrency = 8;
    const refTag = `sql-test-${stamp}`;
    const attempts = await Promise.all(
      Array.from({ length: concurrency }, (_, idx) =>
        admin.rpc('decrement_variant_stock', {
          p_variant_id: variantId,
          p_qty: 1,
          p_reason: 'order_sale',
          p_reference: `${refTag}-${idx}`,
        }),
      ),
    );

    for (const res of attempts) {
      assert.ifError(res.error);
    }

    const successes = attempts.filter(
      (res) => Array.isArray(res.data) && res.data[0]?.success === true,
    );
    const rejections = attempts.filter(
      (res) => Array.isArray(res.data) && res.data[0]?.success === false,
    );

    assert.equal(successes.length, 1, `Expected 1 stock decrement winner, got ${successes.length}`);
    assert.equal(rejections.length, concurrency - 1);

    const { data: finalVar, error: finalErr } = await admin
      .from('product_variants')
      .select('stock_quantity, inventory_count, is_available')
      .eq('id', variantId)
      .single();
    assert.ifError(finalErr);
    assert.equal(finalVar.stock_quantity, 0);
    assert.equal(finalVar.inventory_count, 0);
    assert.equal(finalVar.is_available, false);

    const { data: movements, error: movErr } = await admin
      .from('inventory_movements')
      .select('delta, reason')
      .eq('variant_id', variantId);
    assert.ifError(movErr);
    assert.equal(movements?.length, 1);
    assert.equal(movements?.[0]?.delta, -1);

    console.log(
      `PASS sql_oversell_rpc concurrency=${concurrency} winners=1 rejected=${rejections.length} finalStock=0`,
    );
  } finally {
    if (variantId) {
      await admin.from('inventory_movements').delete().eq('variant_id', variantId);
      await admin.from('product_variants').delete().eq('id', variantId);
    }
    if (productId) {
      await admin.from('products').delete().eq('id', productId);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
