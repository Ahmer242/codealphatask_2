/**
 * Validates a redirect `next` target to ensure it is strictly a same-origin
 * relative path (rejecting protocol-relative `//`, backslashes, or external URLs).
 */
export function sanitizeNextPath(
  rawNext: unknown,
  fallback: string = '/account',
  requiredPrefix?: string,
): string {
  if (typeof rawNext !== 'string') return fallback;

  const candidate = rawNext.trim();
  if (
    !candidate ||
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.startsWith('/\\') ||
    candidate.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(candidate)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(candidate, 'https://example.invalid');
    if (parsed.origin !== 'https://example.invalid') {
      return fallback;
    }

    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (!normalized.startsWith('/') || normalized.startsWith('//')) {
      return fallback;
    }

    if (requiredPrefix && !parsed.pathname.startsWith(requiredPrefix)) {
      return fallback;
    }

    return normalized;
  } catch {
    return fallback;
  }
}

export function sanitizeAdminNextPath(rawNext: unknown): string {
  const target = sanitizeNextPath(rawNext, '/admin/dashboard', '/admin');
  const targetPath = new URL(target, 'https://example.invalid').pathname.replace(/\/+$/, '');
  return targetPath === '/admin' ? '/admin/dashboard' : target;
}

export function getAuthRedirectOrigin(): string {
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (envUrl) {
    try {
      return new URL(envUrl).origin;
    } catch {
      // Fallback below
    }
  }
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://localhost:3000';
}
