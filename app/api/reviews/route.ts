import crypto from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import {
  createReviewSchema,
  detectReviewSpam,
  reviewsListQuerySchema,
  sanitizeReviewPlainText,
  updatePendingReviewSchema,
  REVIEW_BODY_MAX_LENGTH,
  REVIEW_BODY_MIN_LENGTH,
  REVIEW_TITLE_MAX_LENGTH,
} from '@/lib/reviews';
import {
  fetchProductReviewsPayload,
  findVerifiedOrderItemId,
  isReviewsPurchaseRequired,
} from '@/lib/reviews-server';
import { getFeaturedReviews } from '@/lib/supabase/db';
import { createClient, getServiceSupabase } from '@/lib/supabase/server';

const WINDOW_SECONDS = 3600;
const MAX_REVIEWS_PER_USER_PER_HOUR = 5;
const MAX_REVIEWS_PER_IP_PER_HOUR = 15;

declare global {
  var MIVESSORAReviewRateLimits: Map<string, { windowStartMs: number; count: number }> | undefined;
}

function getMemoryRateLimitMap() {
  if (!globalThis.MIVESSORAReviewRateLimits) {
    globalThis.MIVESSORAReviewRateLimits = new Map();
  }
  return globalThis.MIVESSORAReviewRateLimits;
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

function sha256(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function consumeMemoryLimit(keyHash: string, maxRequests: number): boolean {
  const store = getMemoryRateLimitMap();
  const now = Date.now();
  const existing = store.get(keyHash);
  if (!existing || now - existing.windowStartMs > WINDOW_SECONDS * 1000) {
    store.set(keyHash, { windowStartMs: now, count: 1 });
    return true;
  }
  existing.count += 1;
  return existing.count <= maxRequests;
}

async function consumeReviewRateLimit(keyHash: string, maxRequests: number): Promise<boolean> {
  if (!consumeMemoryLimit(keyHash, maxRequests)) {
    return false;
  }

  try {
    const service = getServiceSupabase();
    const { data, error } = await service.rpc('consume_review_submission_limit', {
      p_key_hash: keyHash,
      p_window_seconds: WINDOW_SECONDS,
      p_max_requests: maxRequests,
    });
    if (error || typeof data !== 'boolean') {
      return true;
    }
    return data;
  } catch {
    return true;
  }
}

export async function GET(request: NextRequest) {
  const parsed = reviewsListQuerySchema.safeParse({
    productId: request.nextUrl.searchParams.get('productId') ?? undefined,
    limit: request.nextUrl.searchParams.get('limit') ?? undefined,
    page: request.nextUrl.searchParams.get('page') ?? undefined,
    pageSize: request.nextUrl.searchParams.get('pageSize') ?? undefined,
    sort: request.nextUrl.searchParams.get('sort') ?? undefined,
    rating: request.nextUrl.searchParams.get('rating') ?? undefined,
    verifiedOnly: request.nextUrl.searchParams.get('verifiedOnly') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'Invalid reviews query parameters.' },
      { status: 400 },
    );
  }

  try {
    if (!parsed.data.productId) {
      const reviews = await getFeaturedReviews(parsed.data.limit ?? 3);
      return NextResponse.json({ success: true, data: reviews });
    }

    const payload = await fetchProductReviewsPayload({
      productId: parsed.data.productId,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
      sort: parsed.data.sort,
      rating: parsed.data.rating,
      verifiedOnly: parsed.data.verifiedOnly === 'true',
    });

    return NextResponse.json({ success: true, data: payload });
  } catch (error) {
    console.error('[GET /api/reviews]', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load reviews.' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid request payload.' },
      { status: 400 },
    );
  }

  const parsed = createReviewSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || 'Please check your review fields.',
      },
      { status: 400 },
    );
  }

  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return NextResponse.json(
      { success: false, error: 'Review submission rejected.' },
      { status: 400 },
    );
  }

  const plainTitle = sanitizeReviewPlainText(parsed.data.title, REVIEW_TITLE_MAX_LENGTH);
  const plainBody = sanitizeReviewPlainText(parsed.data.body, REVIEW_BODY_MAX_LENGTH);
  if (plainTitle.length < 2 || plainBody.length < REVIEW_BODY_MIN_LENGTH) {
    return NextResponse.json(
      {
        success: false,
        error: `Please provide plain text with a title and at least ${REVIEW_BODY_MIN_LENGTH} characters.`,
      },
      { status: 400 },
    );
  }

  const spamReason = detectReviewSpam(plainTitle, plainBody);
  if (spamReason) {
    return NextResponse.json({ success: false, error: spamReason }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'Please sign in to submit a product review.' },
        { status: 401 },
      );
    }

    const clientIp = getClientIp(request);
    const [userAllowed, ipAllowed] = await Promise.all([
      consumeReviewRateLimit(sha256(`review-user:${user.id}`), MAX_REVIEWS_PER_USER_PER_HOUR),
      consumeReviewRateLimit(sha256(`review-ip:${clientIp}`), MAX_REVIEWS_PER_IP_PER_HOUR),
    ]);

    if (!userAllowed || !ipAllowed) {
      return NextResponse.json(
        { success: false, error: 'Too many review submissions. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(WINDOW_SECONDS) } },
      );
    }

    const service = getServiceSupabase();
    const { data: product, error: productError } = await service
      .from('products')
      .select('id, slug, is_active')
      .eq('id', parsed.data.productId)
      .maybeSingle();

    if (productError || !product || product.is_active === false) {
      return NextResponse.json(
        { success: false, error: 'Product not found.' },
        { status: 404 },
      );
    }

    const [requirePurchase, verifiedOrderItemId] = await Promise.all([
      isReviewsPurchaseRequired(),
      findVerifiedOrderItemId(user.id, parsed.data.productId),
    ]);

    const isVerified = verifiedOrderItemId !== null;
    if (requirePurchase && !isVerified) {
      return NextResponse.json(
        {
          success: false,
          error: 'Only customers who have purchased this product can submit a review.',
        },
        { status: 403 },
      );
    }

    const { data: existingReview } = await service
      .from('product_reviews')
      .select('id')
      .eq('product_id', parsed.data.productId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existingReview) {
      return NextResponse.json(
        {
          success: false,
          error: 'You have already submitted a review for this product.',
        },
        { status: 409 },
      );
    }

    const insertModern = await supabase.from('product_reviews').insert({
      product_id: parsed.data.productId,
      user_id: user.id,
      order_item_id: verifiedOrderItemId,
      rating: parsed.data.rating,
      title: plainTitle,
      body: plainBody,
      status: 'pending',
      is_approved: false,
      verified_purchase: isVerified,
      is_verified: isVerified,
    });

    if (insertModern.error) {
      const code = insertModern.error.code;
      if (code === '23505') {
        return NextResponse.json(
          { success: false, error: 'You have already submitted a review for this product.' },
          { status: 409 },
        );
      }
      if (code === '42703' || code === 'PGRST204') {
        const legacyInsert = await supabase.from('product_reviews').insert({
          product_id: parsed.data.productId,
          user_id: user.id,
          rating: parsed.data.rating,
          title: plainTitle,
          body: plainBody,
          is_approved: false,
          is_verified: isVerified,
        });

        if (legacyInsert.error) {
          return NextResponse.json(
            { success: false, error: 'Unable to submit review.' },
            { status: legacyInsert.error.code === '42501' ? 403 : 500 },
          );
        }

        const { data: createdLegacy } = await service
          .from('product_reviews')
          .select('id, rating, title, body, is_approved, is_verified, created_at')
          .eq('product_id', parsed.data.productId)
          .eq('user_id', user.id)
          .maybeSingle();

        revalidateTag('reviews', 'max');
        revalidateTag(`product-reviews:${parsed.data.productId}`, 'max');
        revalidatePath(`/products/${product.slug}`);
        return NextResponse.json({ success: true, data: createdLegacy }, { status: 201 });
      }

      return NextResponse.json(
        {
          success: false,
          error:
            code === '42501'
              ? 'You do not have permission to review this product.'
              : 'Unable to submit review.',
        },
        { status: code === '42501' ? 403 : 500 },
      );
    }

    const { data: createdModern } = await service
      .from('product_reviews')
      .select('id, rating, title, body, status, verified_purchase, helpful_count, created_at')
      .eq('product_id', parsed.data.productId)
      .eq('user_id', user.id)
      .maybeSingle();

    revalidateTag('reviews', 'max');
    revalidateTag(`product-reviews:${parsed.data.productId}`, 'max');
    revalidatePath(`/products/${product.slug}`);
    return NextResponse.json({ success: true, data: createdModern }, { status: 201 });
  } catch (error) {
    console.error('[POST /api/reviews]', error);
    return NextResponse.json(
      { success: false, error: 'Unable to submit review right now.' },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid request payload.' },
      { status: 400 },
    );
  }

  const parsed = updatePendingReviewSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || 'Please check your review fields.',
      },
      { status: 400 },
    );
  }

  const plainTitle = sanitizeReviewPlainText(parsed.data.title, REVIEW_TITLE_MAX_LENGTH);
  const plainBody = sanitizeReviewPlainText(parsed.data.body, REVIEW_BODY_MAX_LENGTH);
  if (plainTitle.length < 2 || plainBody.length < REVIEW_BODY_MIN_LENGTH) {
    return NextResponse.json(
      { success: false, error: `Review text must be at least ${REVIEW_BODY_MIN_LENGTH} characters.` },
      { status: 400 },
    );
  }

  const spamReason = detectReviewSpam(plainTitle, plainBody);
  if (spamReason) {
    return NextResponse.json({ success: false, error: spamReason }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized.' }, { status: 401 });
    }

    const updateRes = await supabase
      .from('product_reviews')
      .update({
        rating: parsed.data.rating,
        title: plainTitle,
        body: plainBody,
      })
      .eq('id', parsed.data.reviewId)
      .eq('user_id', user.id)
      .select('id, rating, title, body, created_at')
      .maybeSingle();

    if (updateRes.error) {
      return NextResponse.json(
        { success: false, error: 'Only pending reviews can be edited.' },
        { status: updateRes.error.code === '42501' ? 403 : 500 },
      );
    }

    if (!updateRes.data) {
      return NextResponse.json(
        { success: false, error: 'Pending review not found.' },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data: updateRes.data });
  } catch (error) {
    console.error('[PATCH /api/reviews]', error);
    return NextResponse.json(
      { success: false, error: 'Unable to update review.' },
      { status: 500 },
    );
  }
}
