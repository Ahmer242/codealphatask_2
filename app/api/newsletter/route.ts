import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { NEWSLETTER_CONSENT_TEXT, newsletterFormSchema } from '@/lib/forms/contract';
import { enforceFormRateLimit, getFormClientIp } from '@/lib/forms/rate-limit';
import { sendNewsletterDoubleOptInEmail } from '@/lib/email/send-form-emails';
import { isTurnstileConfigured, verifyTurnstileToken } from '@/lib/security/turnstile';
import { getServiceSupabase } from '@/lib/supabase/server';

const CONFIRM_TTL_MS = 24 * 60 * 60 * 1000;

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    (error.message ?? '').includes('does not exist') ||
    (error.message ?? '').includes('schema cache')
  );
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = newsletterFormSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || 'Valid email and consent are required.',
      },
      { status: 400 },
    );
  }

  const { email, website, turnstileToken } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  // Reject filled honeypot silently before mutating state or limits.
  if (website.trim().length > 0) {
    return NextResponse.json(
      { success: false, error: 'Unable to subscribe.' },
      { status: 400 },
    );
  }

  const clientIp = getFormClientIp(request);
  const rateLimit = await enforceFormRateLimit({
    formName: 'newsletter',
    clientIp,
    email: normalizedEmail,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: 'Too many subscription attempts. Please wait a few minutes and try again.',
      },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } },
    );
  }

  if (isTurnstileConfigured()) {
    const verified = await verifyTurnstileToken(turnstileToken, clientIp);
    if (!verified) {
      return NextResponse.json(
        { success: false, error: 'Security verification failed. Please complete Turnstile and retry.' },
        { status: 400 },
      );
    }
  }

  const service = getServiceSupabase();
  const confirmToken = randomBytes(24).toString('hex');
  const unsubscribeToken = randomBytes(24).toString('hex');
  const confirmExpiresAt = new Date(Date.now() + CONFIRM_TTL_MS).toISOString();
  const nowIso = new Date().toISOString();

  // Check if 014 double opt-in columns are present on newsletter_subscribers.
  const existingRes = await service
    .from('newsletter_subscribers')
    .select('id, status, is_active, unsubscribe_token')
    .ilike('email', normalizedEmail)
    .maybeSingle();

  if (isMissingColumnError(existingRes.error)) {
    // Pre-014 fallback when only id, email, is_active exist.
    const { data: legacyExisting } = await service
      .from('newsletter_subscribers')
      .select('id, is_active')
      .ilike('email', normalizedEmail)
      .maybeSingle();

    if (legacyExisting?.is_active) {
      return NextResponse.json(
        { success: false, error: 'This email is already subscribed.' },
        { status: 409 },
      );
    }

    const legacySave = legacyExisting
      ? await service
          .from('newsletter_subscribers')
          .update({ is_active: true })
          .eq('id', legacyExisting.id)
          .select('id, email')
          .single()
      : await service
          .from('newsletter_subscribers')
          .insert([{ email: normalizedEmail, is_active: true }])
          .select('id, email')
          .single();

    if (legacySave.error) {
      if (legacySave.error.code === '23505') {
        return NextResponse.json(
          { success: false, error: 'This email is already subscribed.' },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { success: false, error: 'Failed to subscribe.' },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      status: 'pending',
      message: 'Please check your email to confirm your newsletter subscription.',
    });
  }

  if (existingRes.data?.status === 'confirmed' || existingRes.data?.is_active === true) {
    return NextResponse.json(
      { success: false, error: 'This email is already subscribed and confirmed.' },
      { status: 409 },
    );
  }

  const effectiveUnsubscribeToken = existingRes.data?.unsubscribe_token || unsubscribeToken;

  const upsertPayload = {
    email: normalizedEmail,
    status: 'pending',
    is_active: false,
    consent_given: true,
    consent_text: NEWSLETTER_CONSENT_TEXT,
    consented_at: nowIso,
    confirm_token: confirmToken,
    confirm_expires_at: confirmExpiresAt,
    unsubscribe_token: effectiveUnsubscribeToken,
    unsubscribed_at: null,
  };

  const saveRes = existingRes.data?.id
    ? await service
        .from('newsletter_subscribers')
        .update(upsertPayload)
        .eq('id', existingRes.data.id)
        .select('id')
        .single()
    : await service
        .from('newsletter_subscribers')
        .insert([upsertPayload])
        .select('id')
        .single();

  if (saveRes.error) {
    if (saveRes.error.code === '23505') {
      return NextResponse.json(
        { success: false, error: 'This email is already subscribed.' },
        { status: 409 },
      );
    }
    console.error('[POST /api/newsletter] save failed:', saveRes.error);
    return NextResponse.json(
      { success: false, error: 'Failed to process subscription.' },
      { status: 500 },
    );
  }

  await sendNewsletterDoubleOptInEmail({
    email: normalizedEmail,
    confirmToken,
    unsubscribeToken: effectiveUnsubscribeToken,
    consentText: NEWSLETTER_CONSENT_TEXT,
  });

  return NextResponse.json({
    success: true,
    status: 'pending',
    message: 'Almost done — check your inbox to confirm your subscription.',
  });
}
