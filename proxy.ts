import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isAdminAppMetadata } from '@/lib/admin-auth-check';
import {
  buildCspHeader,
  getCspMode,
  isSameOriginOrAllowedApiOrigin,
} from '@/lib/security-headers';
import { sanitizeAdminNextPath, sanitizeNextPath } from '@/lib/auth-redirect';

function applyPreviewRobotsHeader(response: NextResponse): NextResponse {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  return response;
}

function applyCspHeaders(
  response: NextResponse,
  cspHeaderName: string,
  cspValue: string,
): NextResponse {
  response.headers.set(cspHeaderName, cspValue);
  return applyPreviewRobotsHeader(response);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isDev = process.env.NODE_ENV !== 'production';

  // 0. Lock down CORS on API routes (webhooks exempt because they use HMAC signatures)
  if (pathname.startsWith('/api')) {
    const originHeader = request.headers.get('origin');
    const isWebhookOrReport =
      pathname.startsWith('/api/webhooks/') || pathname === '/api/csp-report';

    if (!isWebhookOrReport) {
      const originAllowed = isSameOriginOrAllowedApiOrigin(originHeader, request.url, isDev);

      if (request.method === 'OPTIONS') {
        if (!originAllowed || !originHeader) {
          return applyPreviewRobotsHeader(new NextResponse(null, { status: 403 }));
        }
        return applyPreviewRobotsHeader(
          new NextResponse(null, {
            status: 204,
            headers: {
              'Access-Control-Allow-Origin': originHeader,
              'Access-Control-Allow-Credentials': 'true',
              'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
              'Access-Control-Allow-Headers': 'Content-Type, Authorization',
              'Access-Control-Max-Age': '86400',
              Vary: 'Origin',
            },
          }),
        );
      }

      if (originHeader && !originAllowed) {
        return applyPreviewRobotsHeader(
          NextResponse.json(
            { success: false, error: 'Cross-origin API requests are not allowed.' },
            { status: 403, headers: { Vary: 'Origin' } },
          ),
        );
      }
    }

    const apiResponse = NextResponse.next();
    apiResponse.headers.set('Vary', 'Origin');
    if (originHeader && isSameOriginOrAllowedApiOrigin(originHeader, request.url, isDev)) {
      apiResponse.headers.set('Access-Control-Allow-Origin', originHeader);
      apiResponse.headers.set('Access-Control-Allow-Credentials', 'true');
    }
    return applyPreviewRobotsHeader(apiResponse);
  }

  // Generate per-request nonce and CSP header for page responses
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isHttps =
    request.nextUrl.protocol === 'https:' ||
    request.headers.get('x-forwarded-proto') === 'https';
  const cspMode = getCspMode();
  const cspValue = buildCspHeader({ nonce, isDev, isHttps, mode: cspMode });
  const cspHeaderName =
    cspMode === 'enforce'
      ? 'Content-Security-Policy'
      : 'Content-Security-Policy-Report-Only';

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set(cspHeaderName, cspValue);

  let response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  const supabasePublicKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !supabasePublicKey) {
    if (pathname.startsWith('/admin') && pathname !== '/admin/login') {
      const loginUrl = new URL('/admin/login', request.url);
      loginUrl.searchParams.set(
        'next',
        sanitizeAdminNextPath(`${pathname}${request.nextUrl.search}`),
      );
      return applyCspHeaders(NextResponse.redirect(loginUrl), cspHeaderName, cspValue);
    }
    return applyCspHeaders(response, cspHeaderName, cspValue);
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabasePublicKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, {
              ...options,
              path: options?.path ?? '/',
              sameSite: options?.sameSite ?? 'lax',
              secure: process.env.NODE_ENV === 'production' ? true : options?.secure,
            }),
          );
        },
      },
    },
  );

  // Verify user server-side via Supabase Auth (never trust unverified session claims)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 1. Admin route protection gated strictly by app_metadata is_admin()
  if (pathname.startsWith('/admin')) {
    const isAdmin = Boolean(user && isAdminAppMetadata(user));

    if (!isAdmin && pathname !== '/admin/login') {
      const loginUrl = new URL('/admin/login', request.url);
      const nextTarget = sanitizeAdminNextPath(`${pathname}${request.nextUrl.search}`);
      loginUrl.searchParams.set('next', nextTarget);
      if (user) {
        loginUrl.searchParams.set('error', 'forbidden');
      }
      return applyCspHeaders(NextResponse.redirect(loginUrl), cspHeaderName, cspValue);
    }

    if (isAdmin && pathname === '/admin/login') {
      const nextTarget = sanitizeNextPath(
        request.nextUrl.searchParams.get('next'),
        '/admin/dashboard',
        '/admin',
      );
      return applyCspHeaders(
        NextResponse.redirect(new URL(nextTarget, request.url)),
        cspHeaderName,
        cspValue,
      );
    }

    return applyCspHeaders(response, cspHeaderName, cspValue);
  }

  // 2. Customer route protection & session refresh (guest /cart & /checkout remain open)
  const isProtectedCustomerRoute =
    pathname.startsWith('/account') ||
    pathname.startsWith('/profile') ||
    pathname === '/auth/update-password';
  const isCustomerAuthEntryRoute = pathname === '/login' || pathname === '/register';

  if (isProtectedCustomerRoute && !user) {
    const loginUrl = new URL('/login', request.url);
    const nextTarget = sanitizeNextPath(
      `${pathname}${request.nextUrl.search}`,
      '/account',
    );
    loginUrl.searchParams.set('next', nextTarget);
    return applyCspHeaders(NextResponse.redirect(loginUrl), cspHeaderName, cspValue);
  }

  if (isCustomerAuthEntryRoute && user) {
    const nextTarget = sanitizeNextPath(
      request.nextUrl.searchParams.get('next'),
      '/account',
    );
    return applyCspHeaders(
      NextResponse.redirect(new URL(nextTarget, request.url)),
      cspHeaderName,
      cspValue,
    );
  }

  return applyCspHeaders(response, cspHeaderName, cspValue);
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico|images/|icons/).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
