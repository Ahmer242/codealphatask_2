import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function loadEnvFile() {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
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

loadEnvFile();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !anonKey || !serviceKey) {
  console.error('Missing required Supabase env vars (URL, publishable key, service role key).');
  process.exit(1);
}

const adminClient = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function createUserClient() {
  return createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function main() {
  const stamp = Date.now();
  const emailA = `rls-user-a-${stamp}@example.com`;
  const emailB = `rls-user-b-${stamp}@example.com`;
  const password = `RlsTest!${crypto.randomUUID().slice(0, 12)}`;

  let userAId = null;
  let userBId = null;
  let testOrderId = null;
  let testAddressId = null;
  let testCartId = null;
  let testWishlistId = null;
  let testDeletionId = null;

  const results = [];
  const record = (name, status, detail) => {
    results.push({ name, status, detail });
    console.log(`[${status}] ${name}${detail ? ` — ${detail}` : ''}`);
  };

  try {
    const { data: createdA, error: errA } = await adminClient.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'RLS Test User A' },
    });
    if (errA || !createdA.user) throw new Error(`Failed creating User A: ${errA?.message}`);
    userAId = createdA.user.id;

    const { data: createdB, error: errB } = await adminClient.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'RLS Test User B' },
    });
    if (errB || !createdB.user) throw new Error(`Failed creating User B: ${errB?.message}`);
    userBId = createdB.user.id;

    const clientA = createUserClient();
    const clientB = createUserClient();
    const anonClient = createUserClient();

    const signA = await clientA.auth.signInWithPassword({ email: emailA, password });
    if (signA.error) throw new Error(`Sign-in User A failed: ${signA.error.message}`);

    const signB = await clientB.auth.signInWithPassword({ email: emailB, password });
    if (signB.error) throw new Error(`Sign-in User B failed: ${signB.error.message}`);

    // 1. Profiles isolation
    await adminClient.from('profiles').upsert({
      id: userAId,
      email: emailA,
      full_name: 'Private User A',
    });

    const { data: bReadsAProfile } = await clientB
      .from('profiles')
      .select('id, email, full_name')
      .eq('id', userAId);

    const { data: anonReadsProfile } = await anonClient
      .from('profiles')
      .select('id')
      .eq('id', userAId);

    if ((bReadsAProfile?.length ?? 0) === 0 && (anonReadsProfile?.length ?? 0) === 0) {
      record('profiles select isolation', 'PASS', 'User B & anon cannot read User A profile');
    } else {
      record(
        'profiles select isolation',
        'FAIL',
        `User B saw ${bReadsAProfile?.length ?? 0}, anon saw ${anonReadsProfile?.length ?? 0} rows (run 009_auth_rls_and_limits.sql)`,
      );
    }

    const { error: bUpdatesAProfile } = await clientB
      .from('profiles')
      .update({ full_name: 'Tampered' })
      .eq('id', userAId);
    const { data: aProfileAfter } = await adminClient
      .from('profiles')
      .select('full_name')
      .eq('id', userAId)
      .single();

    if (aProfileAfter?.full_name === 'Private User A' || bUpdatesAProfile) {
      record('profiles update isolation', 'PASS', 'User B cannot modify User A profile');
    } else {
      record('profiles update isolation', 'FAIL', 'User B modified User A profile');
    }

    // 2. Addresses CRUD isolation
    const { data: addrInsert, error: addrInsertErr } = await clientA
      .from('addresses')
      .insert({
        user_id: userAId,
        label: 'Home',
        first_name: 'Amina',
        last_name: 'Khan',
        address_line1: 'House 10, Gulberg',
        city: 'Lahore',
        state: 'Punjab',
        postal_code: '54000',
        country: 'PK',
        phone: '03001234567',
        is_default: true,
      })
      .select('id')
      .single();

    if (addrInsertErr || !addrInsert) {
      record('addresses owner insert', 'FAIL', addrInsertErr?.message || 'insert rejected');
    } else {
      testAddressId = addrInsert.id;
      const { data: bSeesAddr } = await clientB
        .from('addresses')
        .select('id')
        .eq('id', testAddressId);
      const { data: bUpdateAddr } = await clientB
        .from('addresses')
        .update({ city: 'Karachi' })
        .eq('id', testAddressId)
        .select('id');
      const { error: bInsertSpoofAddr } = await clientB.from('addresses').insert({
        user_id: userAId,
        label: 'Spoof',
        first_name: 'Evil',
        last_name: 'User',
        address_line1: 'Spoof Street',
        city: 'Lahore',
        state: 'Punjab',
        postal_code: '54000',
        country: 'PK',
        phone: '03000000000',
      });

      if ((bSeesAddr?.length ?? 0) === 0 && (bUpdateAddr?.length ?? 0) === 0 && bInsertSpoofAddr) {
        record('addresses isolation', 'PASS', 'User B cannot select, update, or spoof User A addresses');
      } else {
        record('addresses isolation', 'FAIL', 'Cross-user address access detected');
      }
    }

    // 3. Orders & order_items isolation
    const { data: sampleVariant } = await adminClient
      .from('product_variants')
      .select('id, product_id')
      .limit(1)
      .maybeSingle();

    const { data: orderRow, error: orderErr } = await adminClient
      .from('orders')
      .insert({
        user_id: userAId,
        subtotal: 1500,
        shipping: 0,
        tax: 0,
        discount: 0,
        total: 1500,
        status: 'pending',
        payment_status: 'pending',
        shipping_address: {
          first_name: 'Amina',
          city: 'Lahore',
          phone: '03001234567',
        },
      })
      .select('id')
      .single();

    if (orderErr || !orderRow) {
      record('orders fixture seed', 'FAIL', orderErr?.message || 'Unable to seed test order');
    } else {
      testOrderId = orderRow.id;
      await adminClient.from('order_items').insert({
        order_id: testOrderId,
        product_id: sampleVariant?.product_id ?? null,
        variant_id: sampleVariant?.id ?? null,
        product_name: 'RLS Test Cleanser',
        price: 1500,
        quantity: 1,
      });

      const { data: aSeesOrder } = await clientA
        .from('orders')
        .select('id')
        .eq('id', testOrderId);
      const { data: bSeesOrder } = await clientB
        .from('orders')
        .select('id')
        .eq('id', testOrderId);
      const { data: bSeesOrderItems } = await clientB
        .from('order_items')
        .select('id')
        .eq('order_id', testOrderId);
      const { data: anonSeesOrder } = await anonClient
        .from('orders')
        .select('id')
        .eq('id', testOrderId);

      if (
        (aSeesOrder?.length ?? 0) === 1 &&
        (bSeesOrder?.length ?? 0) === 0 &&
        (bSeesOrderItems?.length ?? 0) === 0 &&
        (anonSeesOrder?.length ?? 0) === 0
      ) {
        record('orders & order_items isolation', 'PASS', 'Owner reads 1; User B & anon read 0');
      } else {
        record('orders & order_items isolation', 'FAIL', 'Cross-user or anon order visibility detected');
      }
    }

    // 4. Wishlists & cart_items isolation
    if (sampleVariant?.product_id && sampleVariant?.id) {
      const { data: wishRow, error: wishErr } = await clientA
        .from('wishlists')
        .insert({ user_id: userAId, product_id: sampleVariant.product_id })
        .select('id')
        .single();
      if (!wishErr && wishRow) {
        testWishlistId = wishRow.id;
        const { data: bSeesWish } = await clientB
          .from('wishlists')
          .select('id')
          .eq('id', testWishlistId);
        if ((bSeesWish?.length ?? 0) === 0) {
          record('wishlists isolation', 'PASS', 'User B cannot read User A wishlists');
        } else {
          record('wishlists isolation', 'FAIL', 'User B read User A wishlist');
        }
      } else {
        record('wishlists owner insert', 'FAIL', wishErr?.message || 'insert failed');
      }

      const { data: cartRow, error: cartErr } = await clientA
        .from('cart_items')
        .insert({
          user_id: userAId,
          product_id: sampleVariant.product_id,
          variant_id: sampleVariant.id,
          quantity: 1,
        })
        .select('id')
        .single();
      if (!cartErr && cartRow) {
        testCartId = cartRow.id;
        const { data: bSeesCart } = await clientB
          .from('cart_items')
          .select('id')
          .eq('id', testCartId);
        if ((bSeesCart?.length ?? 0) === 0) {
          record('cart_items isolation', 'PASS', 'User B cannot read User A cart_items');
        } else {
          record('cart_items isolation', 'FAIL', 'User B read User A cart item');
        }
      } else {
        record('cart_items owner insert', 'FAIL', cartErr?.message || 'insert failed');
      }
    } else {
      record('wishlists & cart_items isolation', 'SKIP', 'No product found in catalog');
    }

    // 5. account_deletion_requests & auth_attempt_limits
    const { data: delRow, error: delErr } = await clientA
      .from('account_deletion_requests')
      .insert({ user_id: userAId, reason: 'RLS verification', status: 'pending' })
      .select('id')
      .single();

    if (delErr && (delErr.code === '42P01' || delErr.code === 'PGRST205')) {
      record(
        'account_deletion_requests isolation',
        'FAIL',
        'Table missing — run 009_auth_rls_and_limits.sql in Supabase SQL Editor',
      );
    } else if (delErr || !delRow) {
      record('account_deletion_requests owner insert', 'FAIL', delErr?.message || 'insert failed');
    } else {
      testDeletionId = delRow.id;
      const { data: bSeesDel } = await clientB
        .from('account_deletion_requests')
        .select('id')
        .eq('id', testDeletionId);
      if ((bSeesDel?.length ?? 0) === 0) {
        record('account_deletion_requests isolation', 'PASS', 'User B cannot read User A deletion request');
      } else {
        record('account_deletion_requests isolation', 'FAIL', 'User B read User A deletion request');
      }
    }

    const { data: limitProbe, error: limitErr } = await clientB
      .from('auth_attempt_limits')
      .select('key_hash')
      .limit(1);
    if (limitErr && (limitErr.code === '42P01' || limitErr.code === 'PGRST205')) {
      record(
        'auth_attempt_limits isolation',
        'FAIL',
        'Table missing — run 009_auth_rls_and_limits.sql in Supabase SQL Editor',
      );
    } else if (limitErr || (limitProbe?.length ?? 0) === 0) {
      record('auth_attempt_limits isolation', 'PASS', 'Authenticated client cannot read rate-limit table');
    } else {
      record('auth_attempt_limits isolation', 'FAIL', 'Authenticated client accessed auth_attempt_limits');
    }
  } finally {
    if (testDeletionId) await adminClient.from('account_deletion_requests').delete().eq('id', testDeletionId);
    if (testCartId) await adminClient.from('cart_items').delete().eq('id', testCartId);
    if (testWishlistId) await adminClient.from('wishlists').delete().eq('id', testWishlistId);
    if (testOrderId) {
      await adminClient.from('order_items').delete().eq('order_id', testOrderId);
      await adminClient.from('orders').delete().eq('id', testOrderId);
    }
    if (testAddressId) await adminClient.from('addresses').delete().eq('id', testAddressId);
    if (userAId) {
      await adminClient.from('profiles').delete().eq('id', userAId);
      await adminClient.auth.admin.deleteUser(userAId);
    }
    if (userBId) {
      await adminClient.from('profiles').delete().eq('id', userBId);
      await adminClient.auth.admin.deleteUser(userBId);
    }
  }

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nRLS Summary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[verify-rls] Fatal error:', err);
  process.exit(1);
});
