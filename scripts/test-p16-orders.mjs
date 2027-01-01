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

async function main() {
  const stamp = Date.now();
  const slug = `p16-order-test-${stamp}-${crypto.randomUUID().slice(0, 6)}`;
  const sku = `P16-${stamp}`;

  let productId = null;
  let variantId = null;
  const createdOrderIds = [];
  let hasFailure = false;

  const assertCheck = (name, ok, detail = '') => {
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ` — ${detail}` : ''}`);
    if (!ok) hasFailure = true;
  };

  try {
    const { data: prod, error: prodErr } = await admin
      .from('products')
      .insert({
        name: `P16 Checkout Test Cleanser ${stamp}`,
        slug,
        description: 'Temporary product for P16 checkout tests.',
        brand: 'Mivessora',
        category: 'Cleansers',
        base_price: 1000,
        is_active: true,
      })
      .select('id')
      .single();

    if (prodErr || !prod) throw new Error(`Product seed failed: ${prodErr?.message}`);
    productId = prod.id;

    let varRes = await admin
      .from('product_variants')
      .insert({
        product_id: productId,
        sku,
        size: '100ml',
        price: 1000,
        inventory_count: 5,
        stock_quantity: 5,
        low_stock_threshold: 5,
        is_available: true,
      })
      .select('id')
      .single();

    if (varRes.error && (varRes.error.code === '42703' || varRes.error.code === 'PGRST204')) {
      varRes = await admin
        .from('product_variants')
        .insert({
          product_id: productId,
          sku,
          size: '100ml',
          price: 1000,
          inventory_count: 5,
          is_available: true,
        })
        .select('id')
        .single();
    }
    if (varRes.error || !varRes.data) throw new Error(`Variant seed failed: ${varRes.error?.message}`);
    variantId = varRes.data.id;

    // 1. Server quote verification
    const quoteRes = await fetch(`${baseUrl}/api/checkout/quote`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        city: 'Karachi',
        payment_method: 'cod',
        items: [{ variant_id: variantId, quantity: 2 }],
      }),
    });
    const quoteJson = await quoteRes.json();
    assertCheck(
      '/api/checkout/quote computes authoritative subtotal=2000, shipping=250, total=2250',
      quoteRes.ok &&
        quoteJson.data?.subtotal === 2000 &&
        quoteJson.data?.shipping === 250 &&
        quoteJson.data?.total === 2250,
      JSON.stringify(quoteJson.data),
    );

    const baseAddress = {
      name: 'Ayesha Khan',
      email: `p16-guest-${stamp}@example.com`,
      phone: '03001234567',
      address_line1: 'House 12, Clifton Block 5',
      city: 'Karachi',
      country: 'PK',
    };

    // 2. Price tampering rejections (item price, subtotal, total)
    const tamperedLineRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.201' },
      body: JSON.stringify({
        shipping_address: baseAddress,
        items: [{ variant_id: variantId, quantity: 1, price: 1 }],
        payment_method: 'cod',
      }),
    });
    assertCheck('Tampered line item price (price: 1) rejected with 409', tamperedLineRes.status === 409, `status=${tamperedLineRes.status}`);

    const tamperedTotalRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.202' },
      body: JSON.stringify({
        shipping_address: baseAddress,
        items: [{ variant_id: variantId, quantity: 2 }],
        payment_method: 'cod',
        total: 10,
      }),
    });
    assertCheck('Tampered order total (total: 10) rejected with 409', tamperedTotalRes.status === 409, `status=${tamperedTotalRes.status}`);

    // 3. Invalid Pakistani phone rejected
    const badPhoneRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.203' },
      body: JSON.stringify({
        shipping_address: { ...baseAddress, phone: '12345' },
        items: [{ variant_id: variantId, quantity: 1 }],
        payment_method: 'cod',
      }),
    });
    assertCheck('Invalid Pakistan phone rejected with 400', badPhoneRes.status === 400, `status=${badPhoneRes.status}`);

    // 4. Guest COD checkout + double-submit idempotency
    const idemKey = `p16-idem-${crypto.randomUUID()}`;
    const validOrderBody = JSON.stringify({
      shipping_address: baseAddress,
      items: [{ variant_id: variantId, quantity: 2 }],
      payment_method: 'cod',
      idempotency_key: idemKey,
      subtotal: 2000,
      shipping: 250,
      cod_fee: 0,
      discount: 0,
      total: 2250,
      notes: 'p16-api-test',
    });

    const [submit1, submit2] = await Promise.all([
      fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '198.51.100.204',
          'x-idempotency-key': idemKey,
        },
        body: validOrderBody,
      }).then(async (r) => ({ status: r.status, json: await r.json() })),
      fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '198.51.100.205',
          'x-idempotency-key': idemKey,
        },
        body: validOrderBody,
      }).then(async (r) => ({ status: r.status, json: await r.json() })),
    ]);

    if (submit1.json?.data?.id) createdOrderIds.push(submit1.json.data.id);
    if (submit2.json?.data?.id && !createdOrderIds.includes(submit2.json.data.id)) {
      createdOrderIds.push(submit2.json.data.id);
    }

    const { data: variantAfter } = await admin
      .from('product_variants')
      .select('inventory_count')
      .eq('id', variantId)
      .single();

    assertCheck(
      'Parallel double submit with same idempotency_key creates 1 order and drops stock from 5 to 3',
      submit1.status === 200 &&
        submit2.status === 200 &&
        submit1.json?.success === true &&
        submit2.json?.success === true &&
        createdOrderIds.length === 1 &&
        Number(variantAfter?.inventory_count) === 3,
      `orders=${createdOrderIds.length}, finalStock=${variantAfter?.inventory_count}`,
    );

    // 5. Token lookup if 013 migration is active on live DB
    const orderToken = submit1.json?.data?.order_token;
    const probeOrderToken = await admin.from('orders').select('order_token').limit(1);
    if (!probeOrderToken.error && orderToken) {
      const tokenRes = await fetch(`${baseUrl}/api/order/${orderToken}`);
      const tokenJson = await tokenRes.json();
      assertCheck(
        '/api/order/[token] resolves created guest order with status history',
        tokenRes.status === 200 && tokenJson.data?.order_number === submit1.json?.data?.order_number,
        `status=${tokenRes.status}`,
      );

      const pageRes = await fetch(`${baseUrl}/order/${orderToken}`);
      assertCheck('/order/[token] confirmation SSR page renders HTTP 200', pageRes.status === 200, `status=${pageRes.status}`);

      // Test cancel_order restock via admin/service RPC
      const { error: cancelErr } = await admin.rpc('cancel_order', {
        p_order_id: createdOrderIds[0],
        p_actor_id: null,
        p_reason: 'P16 restock test',
      });
      const { data: variantRestocked } = await admin
        .from('product_variants')
        .select('inventory_count')
        .eq('id', variantId)
        .single();
      assertCheck(
        'cancel_order RPC restores inventory from 3 back to 5',
        !cancelErr && Number(variantRestocked?.inventory_count) === 5,
        `err=${cancelErr?.message || 'none'}, stock=${variantRestocked?.inventory_count}`,
      );
    } else {
      console.log('[INFO] 013_checkout_and_orders.sql not yet executed on live DB; token confirmation & cancel_order RPC checks will expand once run.');
    }

    if (hasFailure) {
      throw new Error('One or more P16 API checks failed.');
    }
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
  console.error('P16 API verification failed:', err);
  process.exit(1);
});
