import 'server-only';

import { getVerifiedAdminUser } from '@/lib/admin-auth';
import type {
  ProductReviewAggregate,
  ProductReviewItem,
  ProductReviewsPagePayload,
  RatingHistogramBucket,
  ReviewSortOption,
  ReviewStatus,
} from '@/lib/reviews';
import { createClient, getServiceSupabase } from '@/lib/supabase/server';

interface FetchReviewsOptions {
  productId: string;
  page?: number;
  pageSize?: number;
  sort?: ReviewSortOption;
  rating?: number;
  verifiedOnly?: boolean;
}

interface RawReviewRow {
  id: string;
  rating: number;
  title?: string | null;
  body?: string | null;
  status?: string | null;
  verified_purchase?: boolean | null;
  helpful_count?: number | null;
  is_approved?: boolean | null;
  is_verified?: boolean | null;
  created_at?: string | null;
  user?: { full_name?: string | null } | Array<{ full_name?: string | null }> | null;
}

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    (error.message ?? '').includes('column')
  );
}

function mapReviewRow(row: RawReviewRow): ProductReviewItem {
  const profile = Array.isArray(row.user) ? row.user[0] : row.user;
  const authorName = profile?.full_name?.trim().replace(/\s+/g, ' ') || 'Customer';
  const rawStatus = row.status;
  const status: ReviewStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' || rawStatus === 'pending'
      ? rawStatus
      : row.is_approved
        ? 'approved'
        : 'pending';

  return {
    id: row.id,
    rating: Number(row.rating),
    title: row.title ?? null,
    body: row.body ?? null,
    verified_purchase: Boolean(row.verified_purchase ?? row.is_verified),
    helpful_count: Number(row.helpful_count ?? 0),
    status,
    created_at: row.created_at ?? null,
    authorName,
  };
}

export async function isReviewsPurchaseRequired(): Promise<boolean> {
  if (process.env.REVIEWS_REQUIRE_PURCHASE === 'true') {
    return true;
  }

  try {
    const admin = getServiceSupabase();
    const { data, error } = await admin
      .from('store_settings')
      .select('value_bool')
      .eq('key', 'reviews_require_purchase')
      .maybeSingle();

    if (error) return false;
    return data?.value_bool === true;
  } catch {
    return false;
  }
}

export async function findVerifiedOrderItemId(
  userId: string,
  productId: string,
): Promise<string | null> {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('order_items')
    .select('id, orders!inner(user_id, status, payment_status, created_at)')
    .eq('product_id', productId)
    .eq('orders.user_id', userId)
    .limit(10);

  if (error || !Array.isArray(data)) return null;

  for (const row of data) {
    const orderObj = Array.isArray(row.orders) ? row.orders[0] : row.orders;
    const status = (orderObj as { status?: string } | null)?.status ?? '';
    const paymentStatus = (orderObj as { payment_status?: string } | null)?.payment_status ?? '';
    if (
      ['confirmed', 'processing', 'shipped', 'delivered'].includes(status) ||
      paymentStatus === 'completed'
    ) {
      return row.id;
    }
  }
  return null;
}

function buildHistogram(ratings: number[], totalApproved: number): RatingHistogramBucket[] {
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of ratings) {
    if (r >= 1 && r <= 5) {
      counts[r as 1 | 2 | 3 | 4 | 5] += 1;
    }
  }
  const denominator = totalApproved > 0 ? totalApproved : ratings.length;
  return ([5, 4, 3, 2, 1] as const).map((stars) => ({
    stars,
    count: counts[stars],
    percentage: denominator > 0 ? Math.round((counts[stars] / denominator) * 100) : 0,
  }));
}

async function readProductAggregate(productId: string): Promise<{ ratingAvg: number; ratingCount: number }> {
  const supabase = getServiceSupabase();
  const modern = await supabase
    .from('products')
    .select('rating_avg, rating_count, rating, reviews_count')
    .eq('id', productId)
    .maybeSingle();

  if (!modern.error && modern.data) {
    return {
      ratingAvg: Number(modern.data.rating_avg ?? modern.data.rating ?? 0),
      ratingCount: Number(modern.data.rating_count ?? modern.data.reviews_count ?? 0),
    };
  }

  if (isMissingColumnError(modern.error)) {
    const legacy = await supabase
      .from('products')
      .select('rating, reviews_count')
      .eq('id', productId)
      .maybeSingle();
    if (!legacy.error && legacy.data) {
      return {
        ratingAvg: Number(legacy.data.rating ?? 0),
        ratingCount: Number(legacy.data.reviews_count ?? 0),
      };
    }
  }

  return { ratingAvg: 0, ratingCount: 0 };
}

export async function fetchProductReviewsPayload(
  options: FetchReviewsOptions,
): Promise<ProductReviewsPagePayload> {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(20, Math.max(1, options.pageSize ?? 6));
  const sort = options.sort ?? 'newest';

  const service = getServiceSupabase();
  const [aggregateBase, requirePurchase, authUser] = await Promise.all([
    readProductAggregate(options.productId),
    isReviewsPurchaseRequired(),
    (async () => {
      try {
        const client = await createClient();
        const {
          data: { user },
        } = await client.auth.getUser();
        return user;
      } catch {
        return null;
      }
    })(),
  ]);

  // Fetch all approved ratings for accurate 5..1 histogram counts.
  const histogramRatingsResult = await service
    .from('product_reviews')
    .select('rating')
    .eq('product_id', options.productId)
    .eq('is_approved', true);

  const approvedRatings = (histogramRatingsResult.data ?? []).map((r) => Number(r.rating));
  const aggregate: ProductReviewAggregate = {
    ratingAvg: aggregateBase.ratingCount > 0 ? aggregateBase.ratingAvg : 0,
    ratingCount: aggregateBase.ratingCount,
    histogram: buildHistogram(approvedRatings, aggregateBase.ratingCount),
  };

  // Query paginated + filtered approved reviews.
  const buildReviewListQuery = (useModernCols: boolean) => {
    const selectClause = useModernCols
      ? 'id, rating, title, body, status, verified_purchase, helpful_count, is_approved, is_verified, created_at, user:profiles(full_name)'
      : 'id, rating, title, body, is_approved, is_verified, created_at, user:profiles(full_name)';

    let query = service
      .from('product_reviews')
      .select(selectClause, { count: 'exact' })
      .eq('product_id', options.productId)
      .eq('is_approved', true);

    if (options.rating !== undefined) {
      query = query.eq('rating', options.rating);
    }
    if (options.verifiedOnly) {
      query = query.eq(useModernCols ? 'verified_purchase' : 'is_verified', true);
    }

    if (sort === 'highest') {
      query = query.order('rating', { ascending: false }).order('created_at', { ascending: false });
    } else if (sort === 'lowest') {
      query = query.order('rating', { ascending: true }).order('created_at', { ascending: false });
    } else if (sort === 'helpful' && useModernCols) {
      query = query
        .order('helpful_count', { ascending: false })
        .order('created_at', { ascending: false });
    } else {
      query = query.order('created_at', { ascending: false });
    }

    const from = (page - 1) * pageSize;
    return query.range(from, from + pageSize - 1);
  };

  let listRes = await buildReviewListQuery(true);
  if (isMissingColumnError(listRes.error)) {
    listRes = await buildReviewListQuery(false);
  }
  if (listRes.error) {
    throw new Error(listRes.error.message);
  }

  const total = listRes.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const reviews = ((listRes.data ?? []) as unknown as RawReviewRow[]).map(mapReviewRow);

  let myReview: ProductReviewItem | null = null;
  let hasPurchased = false;

  if (authUser) {
    const [ownRes, verifiedOrderItem] = await Promise.all([
      (async () => {
        const modernOwn = await service
          .from('product_reviews')
          .select(
            'id, rating, title, body, status, verified_purchase, helpful_count, is_approved, is_verified, created_at, user:profiles(full_name)',
          )
          .eq('product_id', options.productId)
          .eq('user_id', authUser.id)
          .maybeSingle();
        if (!isMissingColumnError(modernOwn.error)) return modernOwn;
        return service
          .from('product_reviews')
          .select(
            'id, rating, title, body, is_approved, is_verified, created_at, user:profiles(full_name)',
          )
          .eq('product_id', options.productId)
          .eq('user_id', authUser.id)
          .maybeSingle();
      })(),
      findVerifiedOrderItemId(authUser.id, options.productId),
    ]);

    if (ownRes.data) {
      myReview = mapReviewRow(ownRes.data as unknown as RawReviewRow);
    }
    hasPurchased = verifiedOrderItem !== null;
  }

  // Keep admin audit helper import referenced cleanly or let callers query admin state separately.
  void getVerifiedAdminUser;

  return {
    reviews,
    total,
    page,
    pageSize,
    totalPages,
    aggregate,
    myReview,
    isSignedIn: Boolean(authUser),
    requirePurchase,
    hasPurchased,
  };
}
