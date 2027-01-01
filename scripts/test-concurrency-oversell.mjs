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
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseUrl = process.env.CONCURRENCY_BASE_URL || 'http://127.0.0.1:3100';

if (!supabaseUrl || !serviceKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const stamp = Date.now();
  const slug = `conc-oversell-${stamp}-${crypto.randomUUID().slice(0, 6)}`;
  const sku = `CONC-${stamp}`;

  let productId = null;
  let variantId = null;
  const createdOrderIds = [];

  try {
    const { data: product, error: prodErr } = await admin
      .from('products')
      .insert({
        name: `Concurrency Test Serum ${stamp}`,
        slug,
        description: 'Temporary product for atomic concurrency overselling test.',
        brand: 'Mivessora',
        category: 'Cleansers',
        base_price: 500,
        is_active: true,
      })
      .select('id')
      .single();

    if (prodErr || !product) {
      throw new Error(`Failed to create test product: ${prodErr?.message}`);
    }
    productId = product.id;

    // Seed variant with exact 3 remaining units (set stock_quantity if 012 already migrated).
    const baseVariantPayload = {
      product_id: productId,
      sku,
      size: '50ml',
      price: 500,
      inventory_count: 3,
      is_available: true,
    };

    let variantRes = await admin
      .from('product_variants')
      .insert({ ...baseVariantPayload, stock_quantity: 3, low_stock_threshold: 5 })
      .select('id, inventory_count')
      .single();

    if (variantRes.error && (variantRes.error.code === '42703' || variantRes.error.code === 'PGRST204')) {
      variantRes = await admin
        .from('product_variants')
        .insert(baseVariantPayload)
        .select('id, inventory_count')
        .single();
    }

    if (variantRes.error || !variantRes.data) {
      throw new Error(`Failed to create test variant: ${variantRes.error?.message}`);
    }
    variantId = variantRes.data.id;

    console.log(`Seeded temporary variant ${variantId} with inventory_count = 3. Firing 50 parallel orders against ${baseUrl}/api/orders...`);

    const PARALLEL_BUYERS = 50;
    const requests = Array.from({ length: PARALLEL_BUYERS }, (_, index) => {
      const virtualIp = `198.51.${Math.floor(index / 250) + 1}.${(index % 250) + 2}`;
      return fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': virtualIp,
        },
        body: JSON.stringify({
          shipping_address: {
            name: `Parallel Buyer ${index + 1}`,
            email: `buyer-${stamp}-${index + 1}@example.com`,
            phone: '03001234567',
            address_line1: '123 Concurrency Street',
            city: 'Lahore',
            postal_code: '54000',
            country: 'PK',
          },
          items: [{ variant_id: variantId, quantity: 1 }],
          payment_method: 'cod',
          notes: `concurrency-test-${index + 1}`,
        }),
      }).then(async (res) => {
        let json = null;
        try {
          json = await res.json();
        } catch {
          json = null;
        }
        return { index, status: res.status, json };
      });
    });

    const responses = await Promise.all(requests);
    const succeeded = responses.filter((r) => r.status >= 200 && r.status < 300 && r.json?.success);
    const conflicts = responses.filter((r) => r.status === 409);
    const unexpected = responses.filter((r) => !succeeded.includes(r) && !conflicts.includes(r));

    for (const r of succeeded) {
      const orderId = r.json?.data?.id ?? r.json?.order?.id;
      if (orderId) {
        createdOrderIds.push(orderId);
      }
    }

    const { data: orderItemRows, error: oiErr } = await admin
      .from('order_items')
      .select('id, order_id, quantity')
      .eq('variant_id', variantId);
    if (oiErr) throw new Error(`Failed reading order_items: ${oiErr.message}`);

    const { data: finalVariant, error: fvErr } = await admin
      .from('product_variants')
      .select('inventory_count, is_available')
      .eq('id', variantId)
      .single();
    if (fvErr) throw new Error(`Failed reading final variant: ${fvErr.message}`);

    console.log(
      `Results: 2xx succeeded=${succeeded.length}, 409 conflict=${conflicts.length}, other=${unexpected.length}`,
    );
    console.log(
      `DB state: order_items rows=${orderItemRows?.length ?? 0}, final inventory_count=${finalVariant.inventory_count}, is_available=${finalVariant.is_available}`,
    );

    if (unexpected.length > 0) {
      console.error('Unexpected HTTP responses:', unexpected.slice(0, 5));
    }

    // Check optional inventory_movements ledger if 012 is deployed.
    const { data: movementRows, error: mvErr } = await admin
      .from('inventory_movements')
      .select('id, delta, reason')
      .eq('variant_id', variantId);
    if (!mvErr && Array.isArray(movementRows)) {
      console.log(`DB ledger: inventory_movements rows=${movementRows.length}`);
      if (movementRows.length !== 3) {
        throw new Error(`Expected 3 inventory_movements rows, got ${movementRows.length}`);
      }
    }

    if (succeeded.length !== 3) {
      throw new Error(`Expected exactly 3 successful orders, got ${succeeded.length}`);
    }
    if (conflicts.length !== 47) {
      throw new Error(`Expected exactly 47 conflict (409) rejections, got ${conflicts.length}`);
    }
    if ((orderItemRows?.length ?? 0) !== 3) {
      throw new Error(`Expected exactly 3 order_items rows, got ${orderItemRows?.length ?? 0}`);
    }
    if (finalVariant.inventory_count !== 0 || finalVariant.is_available !== false) {
      throw new Error(
        `Expected final inventory_count=0 and is_available=false, got inventory_count=${finalVariant.inventory_count}, is_available=${finalVariant.is_available}`,
      );
    }

    console.log('PASS: 50 parallel orders for 3 units created exact 3 sales with zero oversell.');
  } finally {
    if (variantId) {
      await admin.from('inventory_movements').delete().eq('variant_id', variantId).then(() => {}, () => {});
      await admin.from('order_items').delete().eq('variant_id', variantId);
    }
    if (createdOrderIds.length > 0) {
      await admin.from('orders').delete().in('id', createdOrderIds);
    }
    if (variantId) {
      await admin.from('product_variants').delete().eq('id', variantId);
    }
    if (productId) {
      await admin.from('products').delete().eq('id', productId);
    }
  }
}

main().catch((err) => {
  console.error('Concurrency test failed:', err);
  process.exit(1);
});
