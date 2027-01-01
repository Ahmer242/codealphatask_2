import { NextRequest, NextResponse } from 'next/server';
import { contactFormSchema } from '@/lib/forms/contract';
import { enforceFormRateLimit, getFormClientIp } from '@/lib/forms/rate-limit';
import { isTurnstileConfigured, verifyTurnstileToken } from '@/lib/security/turnstile';
import { sendContactOwnerNotification } from '@/lib/email/send-form-emails';
import { getServiceSupabase } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = contactFormSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || 'Enter a valid name, email, and message.',
      },
      { status: 400 },
    );
  }

  const { name, email, phone, subject, message, website, turnstileToken } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  // Honeypot rejection before hitting DB or rate limit budgets.
  if (website.trim().length > 0) {
    return NextResponse.json(
      { success: false, error: 'Unable to submit form.' },
      { status: 400 },
    );
  }

  const clientIp = getFormClientIp(request);
  const rateLimit = await enforceFormRateLimit({
    formName: 'contact',
    clientIp,
    email: normalizedEmail,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: 'Too many contact requests. Please wait a few minutes and try again.',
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
  let insertRes = await service
    .from('contact_messages')
    .insert([
      {
        name,
        email: normalizedEmail,
        phone: phone || null,
        subject: subject || null,
        message,
        is_read: false,
      },
    ])
    .select('id, created_at')
    .single();

  if (
    insertRes.error &&
    (insertRes.error.code === '42703' ||
      insertRes.error.code === 'PGRST204' ||
      (insertRes.error.message ?? '').includes('phone'))
  ) {
    insertRes = await service
      .from('contact_messages')
      .insert([
        {
          name,
          email: normalizedEmail,
          subject: subject || null,
          message: phone ? `Phone: ${phone}\n\n${message}` : message,
          is_read: false,
        },
      ])
      .select('id, created_at')
      .single();
  }

  if (insertRes.error || !insertRes.data) {
    console.error('[POST /api/contact] insert failed:', insertRes.error);
    return NextResponse.json(
      { success: false, error: 'Failed to submit contact message. Please try again.' },
      { status: 500 },
    );
  }

  const notify = await sendContactOwnerNotification({
    name,
    email: normalizedEmail,
    phone: phone || undefined,
    subject: subject || undefined,
    message,
  });

  return NextResponse.json({
    success: true,
    data: { id: insertRes.data.id },
    ownerNotified: notify.delivered,
    message: 'Thank you for your message! Our team will get back to you soon.',
  });
}
