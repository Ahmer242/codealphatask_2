import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { loginSchema } from '@/lib/auth-validation';
import { createClient, getServiceSupabase } from '@/lib/supabase/server';

const WINDOW_SECONDS = 900; // 15 minutes
const MAX_ATTEMPTS_PER_IP_EMAIL = 10;
const MAX_ATTEMPTS_PER_IP = 25;
const TURNSTILE_FAILURE_THRESHOLD = 3;

interface AttemptRecord {
  windowStartMs: number;
  attemptCount: number;
  failureCount: number;
}

declare global {
  var MIVESSORALoginAttempts: Map<string, AttemptRecord> | undefined;
}

function getMemoryAttemptStore(): Map<string, AttemptRecord> {
  if (!globalThis.MIVESSORALoginAttempts) {
    globalThis.MIVESSORALoginAttempts = new Map<string, AttemptRecord>();
  }
  return globalThis.MIVESSORALoginAttempts;
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

function hashKey(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function readMemoryAttempt(keyHash: string): { attemptCount: number; failureCount: number } {
  const store = getMemoryAttemptStore();
  const now = Date.now();
  const existing = store.get(keyHash);
  if (!existing || now - existing.windowStartMs > WINDOW_SECONDS * 1000) {
    return { attemptCount: 0, failureCount: 0 };
  }
  return {
    attemptCount: existing.attemptCount,
    failureCount: existing.failureCount,
  };
}

function writeMemoryAttempt(
  keyHash: string,
  maxAttempts: number,
  isFailure: boolean,
  resetFailures: boolean,
): { allowed: boolean; attemptCount: number; failureCount: number } {
  const store = getMemoryAttemptStore();
  const now = Date.now();

  if (store.size > 5000) {
    for (const [key, entry] of store.entries()) {
      if (now - entry.windowStartMs > WINDOW_SECONDS * 1000) {
        store.delete(key);
      }
    }
  }

  const existing = store.get(keyHash);
  const expired = !existing || now - existing.windowStartMs > WINDOW_SECONDS * 1000;
  const attemptCount = expired ? 1 : existing.attemptCount + 1;
  const failureCount = resetFailures
    ? 0
    : expired
      ? isFailure
        ? 1
        : 0
      : existing.failureCount + (isFailure ? 1 : 0);

  store.set(keyHash, {
    windowStartMs: expired ? now : existing.windowStartMs,
    attemptCount,
    failureCount,
  });

  return {
    allowed: attemptCount <= maxAttempts,
    attemptCount,
    failureCount,
  };
}

async function readAttemptState(keyHash: string): Promise<{ attemptCount: number; failureCount: number }> {
  try {
    const admin = getServiceSupabase();
    const { data, error } = await admin
      .from('auth_attempt_limits')
      .select('window_started_at, attempt_count, failure_count')
      .eq('key_hash', keyHash)
      .maybeSingle();

    if (error || !data) {
      return readMemoryAttempt(keyHash);
    }

    const startedMs = new Date(data.window_started_at).getTime();
    if (!Number.isFinite(startedMs) || Date.now() - startedMs > WINDOW_SECONDS * 1000) {
      return { attemptCount: 0, failureCount: 0 };
    }

    return {
      attemptCount: typeof data.attempt_count === 'number' ? data.attempt_count : 0,
      failureCount: typeof data.failure_count === 'number' ? data.failure_count : 0,
    };
  } catch {
    return readMemoryAttempt(keyHash);
  }
}

async function recordAttempt(
  keyHash: string,
  maxAttempts: number,
  isFailure: boolean,
  resetFailures: boolean,
): Promise<{ allowed: boolean; attemptCount: number; failureCount: number }> {
  const memoryResult = writeMemoryAttempt(keyHash, maxAttempts, isFailure, resetFailures);
  try {
    const admin = getServiceSupabase();
    const { data, error } = await admin.rpc('check_and_increment_auth_attempt', {
      p_key_hash: keyHash,
      p_window_seconds: WINDOW_SECONDS,
      p_max_attempts: maxAttempts,
      p_is_failure: isFailure,
      p_reset_failures: resetFailures,
    });

    if (error || !Array.isArray(data) || data.length === 0) {
      return memoryResult;
    }

    const row = data[0] as {
      allowed?: boolean;
      attempt_count?: number;
      failure_count?: number;
    };
    return {
      allowed: Boolean(row.allowed),
      attemptCount: typeof row.attempt_count === 'number' ? row.attempt_count : memoryResult.attemptCount,
      failureCount: typeof row.failure_count === 'number' ? row.failure_count : memoryResult.failureCount,
    };
  } catch {
    return memoryResult;
  }
}

function isTurnstileConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() &&
      process.env.TURNSTILE_SECRET_KEY?.trim(),
  );
}

async function verifyTurnstileToken(token: string, clientIp: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return true;

  try {
    const body = new URLSearchParams({
      secret,
      response: token,
      ...(clientIp && clientIp !== 'unknown' ? { remoteip: clientIp } : {}),
    });

    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      cache: 'no-store',
    });

    if (!response.ok) return false;
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Please provide a valid email and password.' },
      { status: 400 },
    );
  }

  const parsed = loginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Please enter a valid email address and password.' },
      { status: 400 },
    );
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const clientIp = getClientIp(request);
  const ipHash = hashKey(`ip:${clientIp}`);
  const ipEmailHash = hashKey(`login:${clientIp}:${normalizedEmail}`);

  const [ipState, ipEmailState] = await Promise.all([
    readAttemptState(ipHash),
    readAttemptState(ipEmailHash),
  ]);

  if (ipState.attemptCount >= MAX_ATTEMPTS_PER_IP || ipEmailState.attemptCount >= MAX_ATTEMPTS_PER_IP_EMAIL) {
    return NextResponse.json(
      {
        error: 'Too many sign-in attempts. Please wait a few minutes and try again.',
        requiresCaptcha: false,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(WINDOW_SECONDS) },
      },
    );
  }

  const captchaEnabled = isTurnstileConfigured();
  const needsCaptcha =
    captchaEnabled &&
    (ipEmailState.failureCount >= TURNSTILE_FAILURE_THRESHOLD ||
      ipState.failureCount >= TURNSTILE_FAILURE_THRESHOLD * 2);

  if (needsCaptcha) {
    const token = parsed.data.turnstileToken?.trim();
    if (!token) {
      return NextResponse.json(
        {
          error: 'Please complete the security verification check before signing in.',
          requiresCaptcha: true,
        },
        { status: 403 },
      );
    }

    const verified = await verifyTurnstileToken(token, clientIp);
    if (!verified) {
      await recordAttempt(ipEmailHash, MAX_ATTEMPTS_PER_IP_EMAIL, true, false);
      return NextResponse.json(
        {
          error: 'Security verification failed. Please retry the check.',
          requiresCaptcha: true,
        },
        { status: 403 },
      );
    }
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      const [nextIp, nextIpEmail] = await Promise.all([
        recordAttempt(ipHash, MAX_ATTEMPTS_PER_IP, true, false),
        recordAttempt(ipEmailHash, MAX_ATTEMPTS_PER_IP_EMAIL, true, false),
      ]);

      if (!nextIp.allowed || !nextIpEmail.allowed) {
        return NextResponse.json(
          {
            error: 'Too many sign-in attempts. Please wait a few minutes and try again.',
            requiresCaptcha: false,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(WINDOW_SECONDS) },
          },
        );
      }

      const showCaptchaNext =
        captchaEnabled &&
        (nextIpEmail.failureCount >= TURNSTILE_FAILURE_THRESHOLD ||
          nextIp.failureCount >= TURNSTILE_FAILURE_THRESHOLD * 2);

      return NextResponse.json(
        {
          error: 'Invalid email or password.',
          requiresCaptcha: showCaptchaNext,
        },
        { status: 401 },
      );
    }

    await Promise.all([
      recordAttempt(ipHash, MAX_ATTEMPTS_PER_IP, false, true),
      recordAttempt(ipEmailHash, MAX_ATTEMPTS_PER_IP_EMAIL, false, true),
    ]);

    return NextResponse.json({
      user: {
        id: data.user.id,
        email: data.user.email ?? normalizedEmail,
      },
    });
  } catch (err) {
    console.error('[auth/login] unexpected error:', err);
    return NextResponse.json(
      { error: 'Unable to sign in right now. Please try again shortly.' },
      { status: 500 },
    );
  }
}
