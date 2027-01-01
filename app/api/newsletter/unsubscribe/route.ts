import { NextRequest, NextResponse } from 'next/server';
import { TOKEN_HEX_PATTERN } from '@/lib/forms/contract';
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

async function markUnsubscribed(token: string): Promise<boolean> {
  if (!TOKEN_HEX_PATTERN.test(token)) return false;

  const service = getServiceSupabase();
  const { data: subscriber, error } = await service
    .from('newsletter_subscribers')
    .select('id')
    .eq('unsubscribe_token', token)
    .maybeSingle();

  if (error || !subscriber) return false;

  const { error: updateError } = await service
    .from('newsletter_subscribers')
    .update({
      status: 'unsubscribed',
      is_active: false,
      unsubscribed_at: new Date().toISOString(),
      confirm_token: null,
      confirm_expires_at: null,
    })
    .eq('id', subscriber.id);

  return !updateError;
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token')?.trim() || '';
  const ok = await markUnsubscribed(token);
  const status = ok ? 'unsubscribed' : 'invalid';
  return NextResponse.redirect(buildNewsletterRedirect(request, status));
}

export async function POST(request: NextRequest) {
  let token = request.nextUrl.searchParams.get('token')?.trim() || '';
  if (!token) {
    try {
      const text = await request.text();
      if (text.trim().startsWith('{')) {
        const parsed = JSON.parse(text) as { token?: unknown };
        if (typeof parsed.token === 'string') token = parsed.token.trim();
      } else {
        const params = new URLSearchParams(text);
        token = params.get('token')?.trim() || '';
      }
    } catch {
      // Fall through cleanly
    }
  }

  const ok = await markUnsubscribed(token);
  if (!ok) {
    return NextResponse.json({ success: false, error: 'Invalid unsubscribe token.' }, { status: 400 });
  }
  return NextResponse.json({ success: true, message: 'You have been unsubscribed.' });
}
