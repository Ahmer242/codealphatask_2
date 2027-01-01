import { NextResponse } from 'next/server';
import { getVerifiedAdminUser } from '@/lib/admin-auth';
import { logServerEvent, reportError } from '@/lib/observability';
import { z } from '@/lib/zod-csp';

const testSchema = z.object({
  target: z.enum(['server', 'sentry']).default('sentry'),
  label: z.string().trim().min(1).max(80).default('p19-verification'),
});

/**
 * Admin-only observability verification route.
 * Never exposed publicly: returns 401 when no verified admin session is present.
 */
export async function POST(request: Request) {
  const admin = await getVerifiedAdminUser();
  if (!admin) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized: admin access required.' },
      { status: 401 },
    );
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = testSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || 'Invalid payload' },
      { status: 400 },
    );
  }

  const syntheticError = new Error(`MIVESSORA Sentry verification (${parsed.data.label})`);
  const { digest } = reportError(syntheticError, {
    route: '/api/admin/observability-test',
    source: 'admin-observability-verification',
    metadata: {
      target: parsed.data.target,
      label: parsed.data.label,
      sentryConfigured: Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN),
    },
  });

  logServerEvent('info', {
    event: 'admin.observability.verification',
    route: '/api/admin/observability-test',
    status: 200,
    metadata: {
      target: parsed.data.target,
      sentryConfigured: Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN),
    },
  });

  return NextResponse.json({
    success: true,
    captured: true,
    sentryConfigured: Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN),
    digest: digest ?? null,
  });
}
