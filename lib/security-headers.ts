import { getSiteUrl } from '@/lib/site-url';

export type CspMode = 'report-only' | 'enforce';

export function getCspMode(): CspMode {
  return process.env.CSP_MODE?.trim().toLowerCase() === 'enforce' ? 'enforce' : 'report-only';
}

export function getSupabaseOrigins(): { httpOrigin: string | null; wsOrigin: string | null } {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!rawUrl) return { httpOrigin: null, wsOrigin: null };

  try {
    const parsed = new URL(rawUrl);
    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return {
      httpOrigin: parsed.origin,
      wsOrigin: `${wsProtocol}//${parsed.host}`,
    };
  } catch {
    return { httpOrigin: null, wsOrigin: null };
  }
}

function parseOriginSafe(rawUrl: string | undefined): string | null {
  if (!rawUrl?.trim()) return null;
  try {
    return new URL(rawUrl.trim()).origin;
  } catch {
    return null;
  }
}

export function getObservabilityOrigins(): {
  sentryIngestOrigin: string | null;
  hasVercelTelemetry: boolean;
  hasGa4: boolean;
  plausibleOrigin: string | null;
} {
  const sentryIngestOrigin =
    parseOriginSafe(process.env.NEXT_PUBLIC_SENTRY_DSN) ??
    parseOriginSafe(process.env.SENTRY_DSN);
  const hasVercelTelemetry = Boolean(process.env.VERCEL);
  const hasGa4 = Boolean(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim());
  const hasPlausible = Boolean(process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN?.trim());
  const plausibleOrigin = hasPlausible
    ? parseOriginSafe(process.env.NEXT_PUBLIC_PLAUSIBLE_HOST || 'https://plausible.io')
    : null;

  return {
    sentryIngestOrigin,
    hasVercelTelemetry,
    hasGa4,
    plausibleOrigin,
  };
}

export interface BuildCspOptions {
  nonce: string;
  isDev: boolean;
  isHttps: boolean;
  mode: CspMode;
}

/**
 * Builds the strict nonce-based Content Security Policy header string.
 * Allowed sources:
 * - script-src: 'self', per-request 'nonce-...', 'strict-dynamic' (plus configured Cloudflare Turnstile, Vercel Analytics, GA4, Plausible, and 'unsafe-eval' in dev only)
 * - style-src: 'self' and 'unsafe-inline' (required by Tailwind runtime styles, next/image inline styles, framer-motion, and react-hot-toast)
 * - img-src: 'self', data:, blob:, Supabase Storage HTTPS origin, and configured GA4 pixel endpoints
 * - font-src: 'self' and data: (Manrope is self-hosted by next/font/google)
 * - connect-src: 'self', Supabase HTTPS + WSS origins, Turnstile, Sentry DSN ingest, Vercel telemetry, GA4, and Plausible
 */
export function buildCspHeader({ nonce, isDev, isHttps, mode }: BuildCspOptions): string {
  const { httpOrigin, wsOrigin } = getSupabaseOrigins();
  const hasTurnstile = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  const { sentryIngestOrigin, hasVercelTelemetry, hasGa4, plausibleOrigin } =
    getObservabilityOrigins();

  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    ...(hasTurnstile ? ['https://challenges.cloudflare.com'] : []),
    ...(hasVercelTelemetry ? ['https://va.vercel-scripts.com'] : []),
    ...(hasGa4 ? ['https://www.googletagmanager.com'] : []),
    ...(plausibleOrigin ? [plausibleOrigin] : []),
    ...(isDev ? ["'unsafe-eval'"] : []),
  ];

  const imgSrc = [
    "'self'",
    'data:',
    'blob:',
    ...(httpOrigin ? [httpOrigin] : []),
    ...(hasGa4 ? ['https://www.google-analytics.com', 'https://www.googletagmanager.com'] : []),
  ];

  const connectSrc = [
    "'self'",
    ...(httpOrigin ? [httpOrigin] : []),
    ...(wsOrigin ? [wsOrigin] : []),
    ...(hasTurnstile ? ['https://challenges.cloudflare.com'] : []),
    ...(sentryIngestOrigin ? [sentryIngestOrigin] : []),
    ...(hasVercelTelemetry
      ? ['https://vitals.vercel-insights.com', 'https://va.vercel-scripts.com']
      : []),
    ...(hasGa4
      ? [
          'https://www.google-analytics.com',
          'https://analytics.google.com',
          'https://region1.google-analytics.com',
          'https://www.googletagmanager.com',
        ]
      : []),
    ...(plausibleOrigin ? [plausibleOrigin] : []),
  ];

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSrc.join(' ')}`,
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(' ')}`,
    hasTurnstile ? "frame-src https://challenges.cloudflare.com" : "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'report-uri /api/csp-report',
    'report-to csp-endpoint',
    ...(isHttps && mode === 'enforce' ? ['upgrade-insecure-requests'] : []),
  ];

  return directives.join('; ');
}

export function getAllowedCorsOrigins(requestOriginUrl: string): Set<string> {
  const allowed = new Set<string>();
  allowed.add(getSiteUrl().origin);

  try {
    const parsedReqUrl = new URL(requestOriginUrl);
    allowed.add(parsedReqUrl.origin);
    if (parsedReqUrl.hostname === 'localhost' || parsedReqUrl.hostname === '127.0.0.1') {
      const portSuffix = parsedReqUrl.port ? `:${parsedReqUrl.port}` : '';
      allowed.add(`${parsedReqUrl.protocol}//localhost${portSuffix}`);
      allowed.add(`${parsedReqUrl.protocol}//127.0.0.1${portSuffix}`);
    }
  } catch {
    // Ignore malformed request URL
  }

  return allowed;
}

export function isSameOriginOrAllowedApiOrigin(
  originHeader: string | null,
  requestUrl: string,
  isDev: boolean,
): boolean {
  if (!originHeader) return true;

  const allowed = getAllowedCorsOrigins(requestUrl);
  if (allowed.has(originHeader)) return true;

  if (isDev) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}
