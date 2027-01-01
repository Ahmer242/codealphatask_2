import fs from 'node:fs';
import path from 'node:path';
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
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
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

const anon = createClient(supabaseUrl, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const stamp = Date.now();
  const createdContactIds = [];
  const createdEmails = [];
  let hasFailures = false;

  const check = (name, ok, detail = '') => {
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ` — ${detail}` : ''}`);
    if (!ok) hasFailures = true;
  };

  try {
    // 1. Honeypot rejection on contact & newsletter
    const contactHoneypot = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        name: 'Bot User',
        email: `bot-${stamp}@example.com`,
        message: 'Spam message attempt from bot',
        website: 'https://spam-bot.example',
      }),
    });
    check('Contact honeypot filled is rejected (400)', contactHoneypot.status === 400, `status=${contactHoneypot.status}`);

    const nlHoneypot = await fetch(`${baseUrl}/api/newsletter`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.11' },
      body: JSON.stringify({
        email: `bot-nl-${stamp}@example.com`,
        consent: true,
        website: 'https://spam-bot.example',
      }),
    });
    check('Newsletter honeypot filled is rejected (400)', nlHoneypot.status === 400, `status=${nlHoneypot.status}`);

    // 2. Newsletter requires explicit consent=true
    const noConsentRes = await fetch(`${baseUrl}/api/newsletter`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.12' },
      body: JSON.stringify({
        email: `noconsent-${stamp}@example.com`,
        consent: false,
      }),
    });
    check('Newsletter without consent=true is rejected (400)', noConsentRes.status === 400, `status=${noConsentRes.status}`);

    // 3. Scripted contact spam burst from single IP (6 attempts, limit 5 per 10 min -> 6th blocked with 429)
    const contactBurstStatuses = [];
    for (let i = 0; i < 6; i += 1) {
      const burstEmail = `contact-burst-${stamp}-${i}@example.com`;
      const res = await fetch(`${baseUrl}/api/contact`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.50' },
        body: JSON.stringify({
          name: `Tester ${i}`,
          email: burstEmail,
          message: `Checking contact rate limit burst request number ${i}.`,
        }),
      });
      const json = await res.json();
      contactBurstStatuses.push(res.status);
      if (json.data?.id) createdContactIds.push(json.data.id);
    }
    check(
      'Contact IP spam burst (6 requests from 203.0.113.50) blocks 6th with 429',
      contactBurstStatuses.slice(0, 5).every((s) => s === 200) && contactBurstStatuses[5] === 429,
      `statuses=${JSON.stringify(contactBurstStatuses)}`,
    );

    // 4. Scripted newsletter spam burst on same email across rotating IPs (4 attempts -> 4th blocked 429)
    const rotatingEmail = `nl-burst-email-${stamp}@example.com`;
    createdEmails.push(rotatingEmail);
    const nlEmailBurstStatuses = [];
    for (let i = 0; i < 4; i += 1) {
      const res = await fetch(`${baseUrl}/api/newsletter`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': `203.0.113.${70 + i}` },
        body: JSON.stringify({
          email: rotatingEmail,
          consent: true,
        }),
      });
      nlEmailBurstStatuses.push(res.status);
    }
    check(
      'Newsletter email spam burst across rotating IPs blocks 4th attempt with 429',
      nlEmailBurstStatuses[0] === 200 &&
        nlEmailBurstStatuses.slice(1, 3).every((s) => s === 200 || s === 409) &&
        nlEmailBurstStatuses[3] === 429,
      `statuses=${JSON.stringify(nlEmailBurstStatuses)}`,
    );

    // 4b. Scripted newsletter spam burst from single IP across rotating emails (6 attempts -> 6th blocked 429)
    const nlIpBurstStatuses = [];
    for (let i = 0; i < 6; i += 1) {
      const e = `nl-burst-ip-${stamp}-${i}@example.com`;
      createdEmails.push(e);
      const res = await fetch(`${baseUrl}/api/newsletter`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.85' },
        body: JSON.stringify({ email: e, consent: true }),
      });
      nlIpBurstStatuses.push(res.status);
    }
    check(
      'Newsletter IP spam burst (6 requests from 203.0.113.85) blocks 6th with 429',
      nlIpBurstStatuses.slice(0, 5).every((s) => s === 200) && nlIpBurstStatuses[5] === 429,
      `statuses=${JSON.stringify(nlIpBurstStatuses)}`,
    );

    // 5. Legitimate contact submission succeeds and persists in contact_messages
    const legitContactEmail = `legit-contact-${stamp}@example.com`;
    const legitContactRes = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.100' },
      body: JSON.stringify({
        name: 'Sana Tariq',
        email: legitContactEmail,
        phone: '03001234567',
        subject: 'Product Inquiry',
        message: 'Is FashWash suitable for combination sensitive skin?',
      }),
    });
    const legitContactJson = await legitContactRes.json();
    if (legitContactJson.data?.id) createdContactIds.push(legitContactJson.data.id);
    check(
      'Legitimate contact submission succeeds (200)',
      legitContactRes.status === 200 && legitContactJson.success === true,
      `status=${legitContactRes.status}`,
    );

    // 6. Legitimate newsletter subscription + double opt-in confirm + dedupe + unsubscribe
    const legitNlEmail = `legit-nl-${stamp}@example.com`;
    createdEmails.push(legitNlEmail);
    const legitNlRes = await fetch(`${baseUrl}/api/newsletter`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.101' },
      body: JSON.stringify({
        email: legitNlEmail,
        consent: true,
      }),
    });
    const legitNlJson = await legitNlRes.json();
    check(
      'Legitimate newsletter subscription enters pending state (200)',
      legitNlRes.status === 200 && legitNlJson.success === true,
      `status=${legitNlRes.status}, state=${legitNlJson.status}`,
    );

    const probeCol = await admin.from('newsletter_subscribers').select('confirm_token, unsubscribe_token, status').limit(1);
    if (!probeCol.error) {
      const { data: subRow } = await admin
        .from('newsletter_subscribers')
        .select('id, status, is_active, confirm_token, unsubscribe_token')
        .eq('email', legitNlEmail)
        .single();

      check(
        'Subscriber row stored as pending & is_active=false prior to double opt-in confirmation',
        subRow?.status === 'pending' && subRow?.is_active === false && Boolean(subRow?.confirm_token),
        `status=${subRow?.status}, is_active=${subRow?.is_active}`,
      );

      const confirmRes = await fetch(`${baseUrl}/api/newsletter/confirm?token=${subRow.confirm_token}`, {
        redirect: 'manual',
      });
      const { data: confirmedRow } = await admin
        .from('newsletter_subscribers')
        .select('status, is_active, confirm_token')
        .eq('id', subRow.id)
        .single();

      check(
        'Double opt-in confirm endpoint activates subscriber and clears confirm_token',
        (confirmRes.status === 307 || confirmRes.status === 302) &&
          confirmedRow?.status === 'confirmed' &&
          confirmedRow?.is_active === true &&
          confirmedRow?.confirm_token === null,
        `httpStatus=${confirmRes.status}, dbStatus=${confirmedRow?.status}`,
      );

      // Dedupe check on confirmed email (with fresh IP to avoid rate limit masking 409)
      const dupRes = await fetch(`${baseUrl}/api/newsletter`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.102' },
        body: JSON.stringify({
          email: legitNlEmail.toUpperCase(),
          consent: true,
        }),
      });
      check('Duplicate confirmed newsletter subscription rejected cleanly with 409', dupRes.status === 409, `status=${dupRes.status}`);

      // Unsubscribe check
      const unsubRes = await fetch(`${baseUrl}/api/newsletter/unsubscribe?token=${subRow.unsubscribe_token}`, {
        redirect: 'manual',
      });
      const { data: unsubRow } = await admin
        .from('newsletter_subscribers')
        .select('status, is_active')
        .eq('id', subRow.id)
        .single();
      check(
        'Unsubscribe link marks subscriber unsubscribed cleanly',
        (unsubRes.status === 307 || unsubRes.status === 302) &&
          unsubRow?.status === 'unsubscribed' &&
          unsubRow?.is_active === false,
        `httpStatus=${unsubRes.status}, dbStatus=${unsubRow?.status}`,
      );
    } else {
      console.log('[INFO] 014_forms_and_newsletter.sql not yet executed on live DB; double opt-in confirm/unsubscribe DB checks will expand once run.');
    }

    // 7. Anon RLS isolation checks (insert-only; zero public read)
    const { data: anonReadContact } = await anon.from('contact_messages').select('id').limit(1);
    check('Anon cannot read contact_messages', (anonReadContact?.length ?? 0) === 0, `rows=${anonReadContact?.length ?? 0}`);

    const { data: anonReadNl } = await anon.from('newsletter_subscribers').select('id').limit(1);
    check('Anon cannot read newsletter_subscribers', (anonReadNl?.length ?? 0) === 0, `rows=${anonReadNl?.length ?? 0}`);

    if (hasFailures) {
      throw new Error('One or more P17 spam/RLS checks failed.');
    }
  } finally {
    if (createdContactIds.length > 0) {
      await admin.from('contact_messages').delete().in('id', createdContactIds);
    }
    if (createdEmails.length > 0) {
      await admin.from('newsletter_subscribers').delete().in('email', createdEmails);
    }
  }
}

main().catch((err) => {
  console.error('P17 spam verification failed:', err);
  process.exit(1);
});
