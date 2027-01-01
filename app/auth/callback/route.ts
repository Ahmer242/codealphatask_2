import { createClient } from '@/lib/supabase/server';
import { sanitizeNextPath } from '@/lib/auth-redirect';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const type = requestUrl.searchParams.get('type');
  const authError = requestUrl.searchParams.get('error');
  const defaultNext = type === 'recovery' ? '/auth/update-password' : '/account';
  const safeNext = sanitizeNextPath(requestUrl.searchParams.get('next'), defaultNext);

  if (authError) {
    const loginUrl = new URL('/login', requestUrl.origin);
    loginUrl.searchParams.set(
      'authError',
      authError === 'access_denied' ? 'access_denied' : 'link_invalid',
    );
    return NextResponse.redirect(loginUrl);
  }

  if (code) {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(new URL(safeNext, requestUrl.origin));
      }
    } catch {
      const loginUrl = new URL('/login', requestUrl.origin);
      loginUrl.searchParams.set('authError', 'callback_failed');
      return NextResponse.redirect(loginUrl);
    }
  }

  const loginUrl = new URL('/login', requestUrl.origin);
  loginUrl.searchParams.set('authError', code ? 'callback_failed' : 'missing_code');
  return NextResponse.redirect(loginUrl);
}
