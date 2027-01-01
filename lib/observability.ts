import * as Sentry from '@sentry/nextjs';
import { redactPiiString, scrubRecord } from '@/lib/observability-scrub';

export interface ObservabilityContext {
  route?: string;
  source?: string;
  digest?: string;
  requestId?: string;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

export type ServerLogLevel = 'info' | 'warn' | 'error';

export interface ServerLogInput {
  event: string;
  route?: string;
  requestId?: string;
  status?: number;
  durationMs?: number;
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

/**
 * Normalizes unknown thrown values without exposing raw stack traces to the UI.
 */
export function getSafeErrorInfo(error: unknown): {
  name: string;
  message: string;
  digest?: string;
} {
  if (error instanceof Error) {
    const maybeDigest = (error as Error & { digest?: unknown }).digest;
    return {
      name: error.name || 'Error',
      message: redactPiiString(error.message || 'Unexpected error'),
      digest: typeof maybeDigest === 'string' && maybeDigest.trim() ? maybeDigest : undefined,
    };
  }

  if (typeof error === 'object' && error !== null && 'digest' in error) {
    const maybeDigest = (error as { digest?: unknown }).digest;
    return {
      name: 'UnknownError',
      message: 'Unexpected error',
      digest: typeof maybeDigest === 'string' && maybeDigest.trim() ? maybeDigest : undefined,
    };
  }

  return {
    name: 'UnknownError',
    message: 'Unexpected error',
  };
}

/**
 * Emits a structured single-line JSON log entry without triggering PII leakage
 * and preserved cleanly in production server logs (`error`/`warn`/`stdout`).
 */
export function logServerEvent(level: ServerLogLevel, input: ServerLogInput): void {
  const entry = {
    level,
    timestamp: new Date().toISOString(),
    service: 'mivessora-web',
    event: input.event,
    ...(input.route ? { route: input.route } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(typeof input.status === 'number' ? { status: input.status } : {}),
    ...(typeof input.durationMs === 'number' ? { durationMs: Math.round(input.durationMs) } : {}),
    ...(input.metadata ? { metadata: scrubRecord(input.metadata) } : {}),
  };

  const line = `${JSON.stringify(entry)}\n`;
  if (level === 'error') {
    console.error('[observability]', line.trim());
    return;
  }
  if (level === 'warn') {
    console.warn('[observability]', line.trim());
    return;
  }
  if (typeof process !== 'undefined' && process.stdout?.write) {
    process.stdout.write(`[observability] ${line}`);
  } else {
    console.info('[observability]', line.trim());
  }
}

/**
 * Structured error logger for client error boundaries and server fallbacks.
 * Forwards captured exceptions to Sentry (when configured) and keeps raw stack traces out of UI.
 */
export function reportError(error: unknown, context: ObservabilityContext = {}): { digest?: string } {
  const info = getSafeErrorInfo(error);
  const digest = context.digest || info.digest;
  const route =
    context.route ?? (typeof window !== 'undefined' ? window.location.pathname : undefined);
  const scrubbedMeta = context.metadata ? scrubRecord(context.metadata) : undefined;

  const payload = {
    level: 'error',
    timestamp: new Date().toISOString(),
    route,
    source: context.source ?? 'app',
    name: info.name,
    message: info.message.slice(0, 300),
    digest,
    ...(context.requestId ? { requestId: context.requestId } : {}),
    ...(scrubbedMeta ? { metadata: scrubbedMeta } : {}),
  };

  console.error('[observability]', JSON.stringify(payload));

  try {
    const captureTarget = error instanceof Error ? error : new Error(info.message);
    Sentry.captureException(captureTarget, {
      tags: {
        source: context.source ?? 'app',
        ...(route ? { route } : {}),
      },
      extra: {
        ...(digest ? { digest } : {}),
        ...(context.requestId ? { requestId: context.requestId } : {}),
        ...(scrubbedMeta ?? {}),
      },
    });
  } catch {
    // Ignore telemetry transport errors so customer flows are never blocked.
  }

  return { digest };
}
