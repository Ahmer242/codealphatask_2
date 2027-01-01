import type { ErrorEvent } from '@sentry/nextjs';

const SENSITIVE_KEYS = new Set([
  'email',
  'phone',
  'telephone',
  'mobile',
  'password',
  'token',
  'secret',
  'authorization',
  'cookie',
  'set-cookie',
  'access_token',
  'refresh_token',
  'id_token',
  'client_secret',
  'api_key',
  'apikey',
  'x_api_key',
  'x_auth_token',
  'x_csrf_token',
  'proxy-authorization',
  'session_token',
  'csrf_token',
  'code_verifier',
  'shipping_address',
  'address',
  'address_line1',
  'address_line2',
  'first_name',
  'last_name',
  'full_name',
  'name',
  'service_role',
  'supabase_service_role_key',
  'resend_api_key',
  'turnstile_secret_key',
  'safepay_api_key',
  'safepay_webhook_secret',
]);

const NORMALIZED_SENSITIVE_KEYS = new Set(
  [...SENSITIVE_KEYS].map((key) => key.toLowerCase().replace(/[-_]/g, '')),
);
const URL_FIELDS = new Set(['url', 'href', 'referer', 'referrer']);
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PK_PHONE_PATTERN = /\b(?:\+?92|0)?3\d{2}[- ]?\d{7}\b/g;
const SENSITIVE_QUERY_PATTERN =
  /(^|[?&])((?:access[-_]?token|refresh[-_]?token|id[-_]?token|token|password|secret|authorization|client[-_]?secret|api[-_]?key|csrf[-_]?token|code[-_]?verifier)=)[^&#\s]*/gi;

function isSensitiveKey(key: string): boolean {
  return NORMALIZED_SENSITIVE_KEYS.has(key.toLowerCase().replace(/[-_]/g, ''));
}

function stripUrlQueryAndFragment(value: string): string {
  const suffixStart = value.search(/[?#]/);
  return redactPiiString(suffixStart === -1 ? value : value.slice(0, suffixStart));
}

/**
 * Redacts common PII and credential-like query values from plain-text log strings.
 */
export function redactPiiString(value: string): string {
  return value
    .replace(EMAIL_PATTERN, '[REDACTED_EMAIL]')
    .replace(PK_PHONE_PATTERN, '[REDACTED_PHONE]')
    .replace(SENSITIVE_QUERY_PATTERN, '$1$2[REDACTED]');
}

function scrubUnknown(value: unknown, depth = 0, fieldName?: string): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (typeof value === 'string') {
    return URL_FIELDS.has(fieldName?.toLowerCase() ?? '')
      ? stripUrlQueryAndFragment(value.slice(0, 500))
      : redactPiiString(value.slice(0, 500));
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => scrubUnknown(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveKey(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = scrubUnknown(entry, depth + 1, key);
      }
    }
    return out;
  }
  return String(value);
}

export function scrubRecord(
  input: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!input) return undefined;
  return scrubUnknown(input, 0) as Record<string, unknown>;
}

/** Sentry `beforeSend` hook that removes request payloads and redacts common PII. */
export function scrubSentryEvent(event: ErrorEvent): ErrorEvent | null {
  delete event.user;

  if (event.transaction) {
    event.transaction = stripUrlQueryAndFragment(event.transaction);
  }

  if (event.message) {
    event.message = redactPiiString(event.message);
  }

  if (event.logentry) {
    event.logentry = {
      ...event.logentry,
      message: event.logentry.message ? redactPiiString(event.logentry.message) : event.logentry.message,
      params: event.logentry.params?.map((param) => scrubUnknown(param)),
    };
  }

  if (event.tags) {
    for (const [k, v] of Object.entries(event.tags)) {
      if (typeof v === 'string') {
        event.tags[k] = redactPiiString(v);
      }
    }
  }

  if (event.contexts) {
    event.contexts = scrubRecord(event.contexts as Record<string, unknown>) as ErrorEvent['contexts'];
  }

  if (event.request) {
    delete event.request.cookies;
    delete event.request.query_string;
    delete event.request.data;
    if (event.request.url) {
      event.request.url = stripUrlQueryAndFragment(event.request.url);
    }
    if (event.request.headers) {
      const cleanedHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(event.request.headers)) {
        const lower = k.toLowerCase();
        if (
          lower === 'x-forwarded-for' ||
          lower === 'proxy-authorization' ||
          isSensitiveKey(lower)
        ) {
          cleanedHeaders[k] = '[REDACTED]';
        } else if (lower === 'referer' || lower === 'referrer') {
          cleanedHeaders[k] = stripUrlQueryAndFragment(v);
        } else {
          cleanedHeaders[k] = redactPiiString(v);
        }
      }
      event.request.headers = cleanedHeaders;
    }
  }

  if (event.extra) {
    event.extra = scrubRecord(event.extra);
  }

  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map((crumb) => ({
      ...crumb,
      message: crumb.message ? redactPiiString(crumb.message) : crumb.message,
      data: crumb.data ? scrubRecord(crumb.data) : crumb.data,
    }));
  }

  if (event.exception?.values) {
    event.exception.values = event.exception.values.map((ex) => ({
      ...ex,
      value: ex.value ? redactPiiString(ex.value) : ex.value,
      ...(ex.stacktrace?.frames
        ? {
            stacktrace: {
              ...ex.stacktrace,
              frames: ex.stacktrace.frames.map((frame) => ({
                ...frame,
                context_line: frame.context_line ? redactPiiString(frame.context_line) : frame.context_line,
                pre_context: frame.pre_context?.map((line) => redactPiiString(line)),
                post_context: frame.post_context?.map((line) => redactPiiString(line)),
                vars: frame.vars ? (scrubRecord(frame.vars as Record<string, unknown>) as typeof frame.vars) : frame.vars,
              })),
            },
          }
        : {}),
    }));
  }

  return event;
}
