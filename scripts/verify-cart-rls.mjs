import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function loadEnvFiles() {
  for (const filename of ['.env.local', '.env']) {
    const envPath = path.join(process.cwd(), filename);
    if (!fs.existsSync(envPath)) continue;
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let val = trimmed.slice(eqIndex + 1).trim();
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
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseUrl = process.env.CONCURRENCY_BASE_URL || 'http://127.0.0.1:3100';

if (!supabaseUrl || !anonKey || !serviceKey) {
  console.error('Missing Supabase env vars.');
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function createUserClient() {
  return createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function main() {
  const stamp = Date.now();
  const password = `CartRls!${crypto.randomUUID().slice(0, 12)}`;
  const emailA = `cart-rls-a-${stamp}@example.com`;
  const emailB = `cart-rls-b-${stamp}@example.com`;

  let userAId = null;
  let userBId = null;
  let cartAId = null;
  let cartItemAId = null;

  const { data: activeVariant } = await admin
    .from('product_variants')
    .select('id, product_id, price')
    .eq('is_available', true)
    .gt('inventory_count', 0)
    .limit(1)
    .single();

  if (!activeVariant) {
    throw new Error('Need at least one available variant to test cart RLS');
  }

  let hasFailures = false;
  const check = (name, ok, detail) => {
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ` — ${detail}` : ''}`);
    if (!ok) hasFailures = true;
  };

  try {
    const resA = await admin.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
    });
    if (resA.error || !resA.data.user) throw resA.error || new Error('User A creation failed');
    userAId = resA.data.user.id;

    const resB = await admin.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
    });
    if (resB.error || !resB.data.user) throw resB.error || new Error('User B creation failed');
    userBId = resB.data.user.id;

    const clientA = createUserClient();
    const clientB = createUserClient();
    const anon = createUserClient();

    await clientA.auth.signInWithPassword({ email: emailA, password });
    await clientB.auth.signInWithPassword({ email: emailB, password });

    // Check whether 012 carts table exists.
    const probeCarts = await admin.from('carts').select('id').limit(1);
    const hasCartsTable = !probeCarts.error;

    if (hasCartsTable) {
      const { data: cartA, error: cartAErr } = await clientA
        .from('carts')
        .insert({ user_id: userAId, status: 'active' })
        .select('id')
        .single();
      check('User A can create own cart', !cartAErr && Boolean(cartA?.id), cartAErr?.message || cartA?.id);
      cartAId = cartA?.id || null;

      const { data: itemA, error: itemAErr } = await clientA
        .from('cart_items')
        .insert({
          cart_id: cartAId,
          user_id: userAId,
          product_id: activeVariant.product_id,
          variant_id: activeVariant.id,
          quantity: 1,
        })
        .select('id')
        .single();
      check('User A can insert cart item in own cart', !itemAErr && Boolean(itemA?.id), itemAErr?.message || itemA?.id);
      cartItemAId = itemA?.id || null;

      const { data: bReadCart } = await clientB.from('carts').select('id').eq('id', cartAId);
      check('User B cannot read User A cart', (bReadCart?.length ?? 0) === 0, `rows=${bReadCart?.length ?? 0}`);

      const { data: anonReadCart } = await anon.from('carts').select('id').eq('id', cartAId);
      check('Anon cannot read carts', (anonReadCart?.length ?? 0) === 0, `rows=${anonReadCart?.length ?? 0}`);

      const { error: bInsertErr } = await clientB.from('cart_items').insert({
        cart_id: cartAId,
        user_id: userAId,
        product_id: activeVariant.product_id,
        variant_id: activeVariant.id,
        quantity: 2,
      });
      check('User B cannot insert into User A cart', Boolean(bInsertErr), bInsertErr?.code || 'unexpectedly allowed');

      const { data: bMovements } = await clientB.from('inventory_movements').select('id').limit(1);
      check('Authenticated non-admin cannot read inventory_movements', (bMovements?.length ?? 0) === 0, `rows=${bMovements?.length ?? 0}`);
    } else {
      const { data: itemA, error: itemAErr } = await clientA
        .from('cart_items')
        .insert({
          user_id: userAId,
          product_id: activeVariant.product_id,
          variant_id: activeVariant.id,
          quantity: 1,
        })
        .select('id')
        .single();
      check('User A can insert cart item (pre-012)', !itemAErr && Boolean(itemA?.id), itemAErr?.message || itemA?.id);
      cartItemAId = itemA?.id || null;
      console.log('[INFO] 012_cart_and_inventory.sql not yet executed on live DB; carts/inventory_movements checks will expand once run.');
    }

    const { data: bReadItems } = await clientB.from('cart_items').select('id').eq('id', cartItemAId);
    check('User B cannot read User A cart_items', (bReadItems?.length ?? 0) === 0, `rows=${bReadItems?.length ?? 0}`);

    const { data: anonReadItems } = await anon.from('cart_items').select('id').eq('id', cartItemAId);
    check('Anon cannot read cart_items', (anonReadItems?.length ?? 0) === 0, `rows=${anonReadItems?.length ?? 0}`);

    // HTTP /api/cart guest cookie & server pricing verification
    const apiRes = await fetch(`${baseUrl}/api/cart`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        variantId: activeVariant.id,
        quantity: 2,
        expectedPrice: 1,
      }),
    });
    const setCookie = apiRes.headers.get('set-cookie') || '';
    const apiJson = await apiRes.json();
    const expectedSubtotal = Number(activeVariant.price) * 2;
    check(
      '/api/cart issues HttpOnly mivessora_cart_sid cookie & calculates server subtotal',
      apiRes.ok &&
        apiJson.success === true &&
        setCookie.includes('mivessora_cart_sid=') &&
        /HttpOnly/i.test(setCookie) &&
        Number(apiJson.data?.subtotal) === expectedSubtotal,
      `status=${apiRes.status}, subtotal=${apiJson.data?.subtotal} (expected ${expectedSubtotal})`,
    );

    if (hasFailures) {
      throw new Error('One or more cart RLS checks failed');
    }
  } finally {
    if (cartItemAId) await admin.from('cart_items').delete().eq('id', cartItemAId);
    if (cartAId) await admin.from('carts').delete().eq('id', cartAId);
    if (userAId) await admin.auth.admin.deleteUser(userAId);
    if (userBId) await admin.auth.admin.deleteUser(userBId);
  }
}

main().catch((err) => {
  console.error('Cart RLS verification failed:', err);
  process.exit(1);
});
