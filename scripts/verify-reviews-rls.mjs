import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function loadEnvFile() {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnvFile();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !anonKey || !serviceKey) {
  console.error('Missing required Supabase env vars.');
  process.exit(1);
}

const adminClient = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function createPublicClient() {
  return createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function main() {
  const stamp = Date.now();
  const emailA = `rev-rls-a-${stamp}@example.com`;
  const emailB = `rev-rls-b-${stamp}@example.com`;
  const password = `RevRls!${crypto.randomUUID().slice(0, 10)}`;

  let userAId = null;
  let userBId = null;
  let testReviewId = null;
  let targetProductId = null;
  let originalRating = 0;
  let originalReviewsCount = 0;

  const results = [];
  const record = (name, status, detail) => {
    results.push({ name, status, detail });
    console.log(`[${status}] ${name}${detail ? ` — ${detail}` : ''}`);
  };

  try {
    const { data: activeProduct } = await adminClient
      .from('products')
      .select('id, rating, reviews_count')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    if (!activeProduct) {
      record('active product fixture', 'FAIL', 'No active product available');
      return;
    }
    targetProductId = activeProduct.id;
    originalRating = Number(activeProduct.rating ?? 0);
    originalReviewsCount = Number(activeProduct.reviews_count ?? 0);

    const [cA, cB] = await Promise.all([
      adminClient.auth.admin.createUser({
        email: emailA,
        password,
        email_confirm: true,
        user_metadata: { full_name: 'Review User A' },
      }),
      adminClient.auth.admin.createUser({
        email: emailB,
        password,
        email_confirm: true,
        user_metadata: { full_name: 'Review User B' },
      }),
    ]);

    if (cA.error || !cA.data.user || cB.error || !cB.data.user) {
      throw new Error('Failed creating temporary review RLS users');
    }
    userAId = cA.data.user.id;
    userBId = cB.data.user.id;

    // Ensure profile rows exist for review FK.
    await adminClient.from('profiles').upsert([
      { id: userAId, email: emailA, full_name: 'Review User A' },
      { id: userBId, email: emailB, full_name: 'Review User B' },
    ]);

    const clientA = createPublicClient();
    const clientB = createPublicClient();
    const anonClient = createPublicClient();

    await clientA.auth.signInWithPassword({ email: emailA, password });
    await clientB.auth.signInWithPassword({ email: emailB, password });

    // Check if migration 011 columns are present on product_reviews.
    const schemaProbe = await adminClient
      .from('product_reviews')
      .select('id, status, verified_purchase, helpful_count')
      .limit(1);
    const has011 = !schemaProbe.error;

    // 1. User A inserts a pending review
    const insertPayload = has011
      ? {
          product_id: targetProductId,
          user_id: userAId,
          rating: 5,
          title: 'RLS pending test',
          body: 'Testing pending visibility and RLS guarantees cleanly.',
          status: 'pending',
          is_approved: false,
        }
      : {
          product_id: targetProductId,
          user_id: userAId,
          rating: 5,
          title: 'RLS pending test',
          body: 'Testing pending visibility and RLS guarantees cleanly.',
          is_approved: false,
        };

    const { error: insertErr } = await clientA
      .from('product_reviews')
      .insert(insertPayload);

    if (insertErr) {
      record('authenticated pending insert', 'FAIL', insertErr.message || 'insert failed');
      return;
    }

    const { data: inserted } = await adminClient
      .from('product_reviews')
      .select('id')
      .eq('product_id', targetProductId)
      .eq('user_id', userAId)
      .maybeSingle();

    if (!inserted) {
      record('authenticated pending insert', 'FAIL', 'inserted row not found');
      return;
    }
    testReviewId = inserted.id;
    record('authenticated pending insert', 'PASS', `Inserted review ${testReviewId}`);

    // 2. Public & User B cannot read pending review; User A can read own pending review
    const [{ data: anonSees }, { data: bSees }, { data: aSees }] = await Promise.all([
      anonClient.from('product_reviews').select('id').eq('id', testReviewId),
      clientB.from('product_reviews').select('id').eq('id', testReviewId),
      clientA.from('product_reviews').select('id').eq('id', testReviewId),
    ]);

    if ((anonSees?.length ?? 0) === 0 && (bSees?.length ?? 0) === 0 && (aSees?.length ?? 0) === 1) {
      record('pending review isolation', 'PASS', 'Only author sees pending review');
    } else {
      record(
        'pending review isolation',
        'FAIL',
        `anon=${anonSees?.length}, userB=${bSees?.length}, userA=${aSees?.length}`,
      );
    }

    // 3. User B cannot modify User A's review
    const { data: bModified } = await clientB
      .from('product_reviews')
      .update({ title: 'Tampered by B' })
      .eq('id', testReviewId)
      .select('id');

    if ((bModified?.length ?? 0) === 0) {
      record('cross-user update blocked', 'PASS', 'User B updated 0 rows');
    } else {
      record('cross-user update blocked', 'FAIL', 'User B modified User A review');
    }

    // 4. Post-011 checks: self-approve blocked, unique constraint, trigger aggregate update, lock approved edits
    if (!has011) {
      record(
        '011 triggers, self-approve lock & unique index',
        'FAIL',
        'Migration 011_reviews_system.sql not yet executed in Supabase SQL Editor',
      );
    } else {
      const { error: selfApproveErr } = await clientA
        .from('product_reviews')
        .update({ status: 'approved', is_approved: true })
        .eq('id', testReviewId);

      if (selfApproveErr) {
        record('self-approve blocked by RLS', 'PASS', 'Author cannot approve own review');
      } else {
        const { data: checkRow } = await adminClient
          .from('product_reviews')
          .select('status')
          .eq('id', testReviewId)
          .single();
        record(
          'self-approve blocked by RLS',
          checkRow?.status === 'pending' ? 'PASS' : 'FAIL',
          `status stayed ${checkRow?.status}`,
        );
      }

      const { error: dupErr } = await clientA
        .from('product_reviews')
        .insert({
          product_id: targetProductId,
          user_id: userAId,
          rating: 4,
          title: 'Duplicate attempt',
          body: 'Should be rejected by unique product/user index.',
          status: 'pending',
          is_approved: false,
        });
      record(
        'unique review per user & product',
        dupErr ? 'PASS' : 'FAIL',
        dupErr ? 'Duplicate rejected cleanly' : 'Duplicate insert unexpectedly allowed',
      );

      // Admin approves review -> trigger updates rating_avg & rating_count on products
      await adminClient
        .from('product_reviews')
        .update({ status: 'approved', is_approved: true })
        .eq('id', testReviewId);

      const [{ data: anonAfter }, { data: prodAfter }] = await Promise.all([
        anonClient.from('product_reviews').select('id').eq('id', testReviewId),
        adminClient
          .from('products')
          .select('rating_avg, rating_count')
          .eq('id', targetProductId)
          .single(),
      ]);

      if ((anonAfter?.length ?? 0) === 1 && Number(prodAfter?.rating_count ?? 0) >= 1) {
        record(
          'approval trigger & public visibility',
          'PASS',
          `rating_avg=${prodAfter?.rating_avg}, rating_count=${prodAfter?.rating_count}`,
        );
      } else {
        record('approval trigger & public visibility', 'FAIL', 'Trigger aggregate did not update');
      }

      // Approved review cannot be edited by author
      const { data: editApproved } = await clientA
        .from('product_reviews')
        .update({ body: 'Edited after approval attempt' })
        .eq('id', testReviewId)
        .select('id');
      record(
        'approved review locked for author edits',
        (editApproved?.length ?? 0) === 0 ? 'PASS' : 'FAIL',
        'Only pending reviews are author-editable',
      );
    }
  } finally {
    if (testReviewId) {
      await adminClient.from('product_reviews').delete().eq('id', testReviewId);
    }
    if (targetProductId) {
      await adminClient
        .from('products')
        .update({ rating: originalRating, reviews_count: originalReviewsCount })
        .eq('id', targetProductId);
    }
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
  console.log(`\nReviews RLS Summary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[verify-reviews-rls] Fatal:', err);
  process.exit(1);
});
