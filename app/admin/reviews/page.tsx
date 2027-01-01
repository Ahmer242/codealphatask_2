import { redirect } from 'next/navigation';
import AdminReviewsClient, { type AdminReviewRow } from '@/components/admin/AdminReviewsClient';
import { getVerifiedAdminUser } from '@/lib/admin-auth';
import type { ReviewStatus } from '@/lib/reviews';
import { getServiceSupabase } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AdminReviewsPage() {
  const admin = await getVerifiedAdminUser();
  if (!admin) {
    redirect('/admin/login?next=/admin/reviews');
  }

  const supabase = getServiceSupabase();
  let reviewsRes = await supabase
    .from('product_reviews')
    .select(
      'id, product_id, rating, title, body, status, verified_purchase, is_verified, is_approved, created_at, product:products(name), user:profiles(full_name)',
    )
    .order('created_at', { ascending: false })
    .limit(100);

  if (
    reviewsRes.error &&
    (reviewsRes.error.code === '42703' ||
      reviewsRes.error.code === 'PGRST204' ||
      (reviewsRes.error.message ?? '').includes('column'))
  ) {
    reviewsRes = (await supabase
      .from('product_reviews')
      .select(
        'id, product_id, rating, title, body, is_verified, is_approved, created_at, product:products(name), user:profiles(full_name)',
      )
      .order('created_at', { ascending: false })
      .limit(100)) as unknown as typeof reviewsRes;
  }

  const formatted: AdminReviewRow[] = (reviewsRes.data ?? []).map((row) => {
    const productRelation = Array.isArray(row.product) ? row.product[0] : row.product;
    const profileRelation = Array.isArray(row.user) ? row.user[0] : row.user;
    const rawStatus = (row as { status?: string | null }).status;
    const status: ReviewStatus =
      rawStatus === 'approved' || rawStatus === 'rejected' || rawStatus === 'pending'
        ? rawStatus
        : row.is_approved
          ? 'approved'
          : 'pending';
    const verifiedPurchase = Boolean(
      (row as { verified_purchase?: boolean | null }).verified_purchase ?? row.is_verified,
    );

    return {
      id: row.id,
      product_id: row.product_id,
      productName: (productRelation as { name?: string } | null)?.name || 'Product',
      authorName: (profileRelation as { full_name?: string | null } | null)?.full_name || 'Customer',
      rating: Number(row.rating),
      title: row.title ?? null,
      body: row.body ?? null,
      is_verified: verifiedPurchase,
      is_approved: Boolean(row.is_approved),
      status,
      created_at: row.created_at,
    };
  });

  return <AdminReviewsClient initialReviews={formatted} />;
}
