import { NextResponse } from 'next/server';
import { logServerEvent } from '@/lib/observability';
import { getAnonSupabase } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type AnalyticsProviderStatus = 'ga4' | 'plausible' | 'none';

function resolveAnalyticsProvider(): AnalyticsProviderStatus {
  if (process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim()) return 'ga4';
  if (process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN?.trim()) return 'plausible';
  return 'none';
}

export async function GET() {
  const startedAt = performance.now();
  const requestId = crypto.randomUUID().slice(0, 8);
  const siteUrlConfigured = Boolean(process.env.NEXT_PUBLIC_SITE_URL?.trim());
  const supabaseUrlConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim());
  const sentryConfigured = Boolean(
    process.env.SENTRY_DSN?.trim() || process.env.NEXT_PUBLIC_SENTRY_DSN?.trim(),
  );

  let dbOk = false;
  let dbLatencyMs = 0;

  if (supabaseUrlConfigured) {
    const dbStart = performance.now();
    try {
      const supabase = getAnonSupabase();
      const { error } = await supabase
        .from('products')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true);

      dbLatencyMs = Math.round(performance.now() - dbStart);
      dbOk = !error;
    } catch {
      dbLatencyMs = Math.round(performance.now() - dbStart);
      dbOk = false;
    }
  }

  const healthy = dbOk && supabaseUrlConfigured && siteUrlConfigured;
  const durationMs = Math.round(performance.now() - startedAt);
  const status = healthy ? 200 : 503;

  logServerEvent(healthy ? 'info' : 'error', {
    event: 'health.check',
    route: '/api/health',
    requestId,
    status,
    durationMs,
    metadata: {
      dbOk,
      dbLatencyMs,
      siteUrlConfigured,
      sentryConfigured,
    },
  });

  return NextResponse.json(
    {
      status: healthy ? 'ok' : 'degraded',
      service: 'mivessora-web',
      timestamp: new Date().toISOString(),
      requestId,
      checks: {
        database: {
          ok: dbOk,
          latencyMs: dbLatencyMs,
        },
        config: {
          siteUrlConfigured,
          supabaseUrlConfigured,
        },
        telemetry: {
          sentryConfigured,
          vercelTelemetryEnabled: Boolean(process.env.VERCEL),
          analyticsProvider: resolveAnalyticsProvider(),
        },
      },
    },
    {
      status,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    },
  );
}
