import 'server-only';

import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase/server';

const WINDOW_SECONDS = 600; // 10 minutes
const MAX_REQUESTS_PER_IP = 5;
const MAX_REQUESTS_PER_EMAIL = 3;

interface MemoryBucket {
  windowStartedAt: number;
  count: number;
}

const MEMORY_BUCKETS = new Map<string, MemoryBucket>();

export function getFormClientIp(request: NextRequest): string {
  const forwardedFor =
    request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-forwarded-for');
  return (
    request.headers.get('x-real-ip') ||
    forwardedFor?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function hashRateKey(raw: string): string {
  const secret =
    process.env.FORM_RATE_LIMIT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'mivessora-form-limit';
  return createHash('sha256').update(`${raw}:${secret}`).digest('hex');
}

function consumeMemoryLimit(keyHash: string, maxAttempts: number): boolean {
  const now = Date.now();
  const windowMs = WINDOW_SECONDS * 1000;
  const existing = MEMORY_BUCKETS.get(keyHash);
  if (!existing || now - existing.windowStartedAt >= windowMs) {
    MEMORY_BUCKETS.set(keyHash, { windowStartedAt: now, count: 1 });
    return 1 <= maxAttempts;
  }
  existing.count += 1;
  return existing.count <= maxAttempts;
}

async function consumeSingleLimit(keyHash: string, maxAttempts: number): Promise<boolean> {
  try {
    const service = getServiceSupabase();
    const { data, error } = await service.rpc('consume_form_rate_limit', {
      p_key_hash: keyHash,
      p_window_seconds: WINDOW_SECONDS,
      p_max_attempts: maxAttempts,
    });

    if (!error && typeof data === 'boolean') {
      return data;
    }

    const missingRpc =
      error?.code === '42883' ||
      error?.code === 'PGRST202' ||
      (error?.message ?? '').includes('Could not find the function') ||
      (error?.message ?? '').includes('does not exist');

    if (missingRpc || !error) {
      return consumeMemoryLimit(keyHash, maxAttempts);
    }

    return consumeMemoryLimit(keyHash, maxAttempts);
  } catch {
    return consumeMemoryLimit(keyHash, maxAttempts);
  }
}

export async function enforceFormRateLimit(params: {
  formName: 'contact' | 'newsletter';
  clientIp: string;
  email: string;
}): Promise<{ allowed: boolean; retryAfterSeconds: number; reason?: 'ip' | 'email' }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const ipHash = hashRateKey(`${params.formName}:ip:${params.clientIp}`);
  const emailHash = hashRateKey(`${params.formName}:email:${normalizedEmail}`);

  const [ipAllowed, emailAllowed] = await Promise.all([
    consumeSingleLimit(ipHash, MAX_REQUESTS_PER_IP),
    consumeSingleLimit(emailHash, MAX_REQUESTS_PER_EMAIL),
  ]);

  if (!ipAllowed) {
    return { allowed: false, retryAfterSeconds: WINDOW_SECONDS, reason: 'ip' };
  }
  if (!emailAllowed) {
    return { allowed: false, retryAfterSeconds: WINDOW_SECONDS, reason: 'email' };
  }
  return { allowed: true, retryAfterSeconds: WINDOW_SECONDS };
}
