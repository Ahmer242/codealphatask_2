import { NextRequest, NextResponse } from 'next/server';
import { searchApiQuerySchema } from '@/lib/search-contract';
import {
  checkSearchRateLimit,
  logZeroResultSearch,
  searchStorefrontProducts,
} from '@/lib/search';

export async function GET(request: NextRequest) {
  const allowed = await checkSearchRateLimit(request);
  if (!allowed) {
    return NextResponse.json(
      { success: false, error: 'Too many search requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  }

  const parsed = searchApiQuerySchema.safeParse({
    q: request.nextUrl.searchParams.get('q') ?? '',
    limit: request.nextUrl.searchParams.get('limit') ?? undefined,
    offset: request.nextUrl.searchParams.get('offset') ?? undefined,
    source: request.nextUrl.searchParams.get('source') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid search query.',
      },
      { status: 400 },
    );
  }

  const { q, limit, offset, source } = parsed.data;

  try {
    const result = await searchStorefrontProducts(q, limit, offset);

    if (result.total === 0) {
      void logZeroResultSearch({ query: q, source });
    }

    return NextResponse.json(
      { success: true, data: result },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      },
    );
  } catch (error) {
    console.error(
      '[GET /api/search]',
      error instanceof Error ? error.message : 'Unknown search error',
    );
    return NextResponse.json(
      { success: false, error: 'Search is temporarily unavailable.' },
      { status: 500 },
    );
  }
}
