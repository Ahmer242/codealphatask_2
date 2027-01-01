import { NextRequest, NextResponse } from 'next/server';
import { TOKEN_HEX_PATTERN } from '@/lib/forms/contract';
import { sendNewsletterConfirmedEmail } from '@/lib/email/send-form-emails';
import { absoluteSiteUrl } from '@/lib/site-url';
import { getServiceSupabase } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function buildNewsletterRedirect(request: NextRequest, status: string): URL {
  const path = `/newsletter?status=${encodeURIComponent(status)}`;
  const host = request.nextUrl.hostname;
  if (host === '127.0.0.1' || host === 'localhost') {
    return new URL(path, request.url);
  }
  try {
    return new URL(absoluteSiteUrl(path));
  } catch {
    return new URL(path, request.url);
  }
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token')?.trim() || '';
  if (!TOKEN_HEX_PATTERN.test(token)) {
    return NextResponse.redirect(buildNewsletterRedirect(request, 'invalid'));
  }

  const service = getServiceSupabase();
  const { data: subscriber, error } = await service
    .from('newsletter_subscribers')
    .select('id, email, confirm_expires_at, unsubscribe_token, status')
    .eq('confirm_token', token)
    .maybeSingle();

  if (error || !subscriber) {
    return NextResponse.redirect(buildNewsletterRedirect(request, 'invalid'));
  }

  if (
    subscriber.confirm_expires_at &&
    new Date(subscriber.confirm_expires_at).getTime() <= Date.now()
  ) {
    return NextResponse.redirect(buildNewsletterRedirect(request, 'expired'));
  }

  const nowIso = new Date().toISOString();
  const { error: updateError } = await service
    .from('newsletter_subscribers')
    .update({
      status: 'confirmed',
      is_active: true,
      confirmed_at: nowIso,
      confirm_token: null,
      confirm_expires_at: null,
      unsubscribed_at: null,
    })
    .eq('id', subscriber.id);

  if (updateError) {
    return NextResponse.redirect(buildNewsletterRedirect(request, 'invalid'));
  }

  if (subscriber.unsubscribe_token) {
    await sendNewsletterConfirmedEmail({
      email: subscriber.email,
      unsubscribeToken: subscriber.unsubscribe_token,
    });
  }

  return NextResponse.redirect(buildNewsletterRedirect(request, 'confirmed'));
}
