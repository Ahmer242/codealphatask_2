import ProductReviewsClient from '@/components/product/ProductReviewsClient';
import RefreshButton from '@/components/ui/RefreshButton';
import { reportError } from '@/lib/observability';
import type { ProductReviewsPagePayload } from '@/lib/reviews';
import { fetchProductReviewsPayload } from '@/lib/reviews-server';

export default async function ProductReviewsSection({
  productId,
  productSlug,
}: {
  productId: string;
  productSlug?: string;
}) {
  let initialData: ProductReviewsPagePayload | null = null;

  try {
    initialData = await fetchProductReviewsPayload({
      productId,
      page: 1,
      pageSize: 6,
      sort: 'newest',
    });
  } catch (error) {
    reportError(error, { route: '/products/[slug]', source: 'product-reviews-stream' });
  }

  if (!initialData) {
    return (
      <section className="mt-10 sm:mt-14 border-t border-neutral-200 pt-8" aria-label="Customer reviews">
        <div className="mb-6">
          <h2 className="text-xl sm:text-2xl font-bold text-neutral-900">Customer Reviews</h2>
        </div>
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-sm text-red-800">Customer reviews could not be loaded right now.</p>
          <RefreshButton label="Retry" className="sm:w-auto" />
        </div>
      </section>
    );
  }

  return (
    <ProductReviewsClient
      productId={productId}
      productSlug={productSlug}
      initialData={initialData}
    />
  );
}
