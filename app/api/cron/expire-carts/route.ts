import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { getServiceSupabase } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function isAuthorizedCronRequest(request: NextRequest): { ok: true } | { ok: false; status: number; error: string } {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: 'CRON_SECRET is not configured',
    };
  }

  const header = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;

  const headerBuf = Buffer.from(header);
  const expectedBuf = Buffer.from(expected);
  if (
    headerBuf.length !== expectedBuf.length ||
    !timingSafeEqual(headerBuf, expectedBuf)
  ) {
    return {
      ok: false,
      status: 401,
      error: 'Unauthorized',
    };
  }

  return { ok: true };
}

async function handleExpireCarts(request: NextRequest) {
  const auth = isAuthorizedCronRequest(request);
  if (!auth.ok) {
    return NextResponse.json(
      { success: false, error: auth.error },
      { status: auth.status }
    );
  }

  const service = getServiceSupabase();
  const { data, error } = await service.rpc('expire_stale_carts');

  if (error) {
    const missingRpc =
      error.code === '42883' ||
      error.code === 'PGRST202' ||
      (error.message ?? '').includes('Could not find the function') ||
      (error.message ?? '').includes('does not exist');

    if (missingRpc) {
      return NextResponse.json({
        success: true,
        expiredCount: 0,
        migrationApplied: false,
      });
    }

    console.error('[CRON expire-carts] RPC failed:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to expire stale carts' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    expiredCount: typeof data === 'number' ? data : 0,
    migrationApplied: true,
  });
}

export async function GET(request: NextRequest) {
  return handleExpireCarts(request);
}

export async function POST(request: NextRequest) {
  return handleExpireCarts(request);
}
