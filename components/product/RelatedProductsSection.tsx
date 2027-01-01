import Link from 'next/link';
import ProductCard from '@/components/product/ProductCard';
import RefreshButton from '@/components/ui/RefreshButton';
import { getRelatedProducts, type PublicCatalogProduct } from '@/lib/supabase/db';
import { reportError } from '@/lib/observability';

export default async function RelatedProductsSection({
  productId,
  category,
}: {
  productId: string;
  category?: string | null;
}) {
  let relatedProducts: PublicCatalogProduct[] = [];
  let loadFailed = false;

  try {
    relatedProducts = await getRelatedProducts(productId, category, 4);
  } catch (error) {
    loadFailed = true;
    reportError(error, { route: '/products/[slug]', source: 'related-products-stream' });
  }

  return (
    <section className="mt-10 sm:mt-14 border-t border-neutral-200 pt-8" aria-label="Related products">
      <div className="flex items-center justify-between gap-4 mb-6">
        <h2 className="text-xl sm:text-2xl font-bold text-neutral-900">Related Products</h2>
        <Link
          href="/products"
          className="min-h-[44px] inline-flex items-center text-sm font-semibold text-deep-ocean hover:underline underline-offset-4"
        >
          View All Products
        </Link>
      </div>

      {loadFailed ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-sm text-red-800">Related products could not be loaded right now.</p>
          <RefreshButton label="Retry" className="sm:w-auto" />
        </div>
      ) : relatedProducts.length === 0 ? (
        <p className="text-sm text-neutral-600">
          No additional products are available in this collection yet.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {relatedProducts.map((item) => (
            <ProductCard key={item.id} product={item} headingLevel="h3" />
          ))}
        </div>
      )}
    </section>
  );
}
