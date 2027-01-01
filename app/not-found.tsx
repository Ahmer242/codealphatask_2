import Link from 'next/link';
import { Search, ArrowRight } from 'lucide-react';
import ProductCard from '@/components/product/ProductCard';
import { getHomepageProducts } from '@/lib/supabase/db';
import { reportError } from '@/lib/observability';

export default async function NotFound() {
  let popularProducts: Awaited<ReturnType<typeof getHomepageProducts>> = [];
  try {
    popularProducts = (await getHomepageProducts()).slice(0, 4);
  } catch (error) {
    reportError(error, { route: '/not-found', source: 'not-found-popular-products' });
    popularProducts = [];
  }

  return (
    <div className="min-h-[75vh] bg-ivory px-4 py-12 sm:py-16">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-2xl rounded-2xl border border-neutral-200 bg-white p-6 sm:p-10 text-center shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-deep-ocean">
            404 · Page Not Found
          </p>
          <h1 className="mt-3 text-3xl sm:text-4xl font-bold text-deep-ocean">
            We couldn&apos;t find that page
          </h1>
          <p className="mt-3 text-sm sm:text-base text-neutral-600">
            The link may have moved or been removed. Search our skincare catalog or explore available products below.
          </p>

          <form
            action="/products"
            method="get"
            role="search"
            aria-label="Search store products"
            className="mt-6 flex flex-col sm:flex-row gap-2.5"
          >
            <label htmlFor="not-found-search" className="sr-only">
              Search products
            </label>
            <div className="relative flex-1">
              <Search
                size={18}
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-600 pointer-events-none"
              />
              <input
                id="not-found-search"
                type="search"
                name="q"
                placeholder="Search skincare products..."
                className="w-full min-h-[44px] rounded-lg border border-neutral-300 bg-white pl-10 pr-4 py-2.5 text-sm text-deep-ocean placeholder:text-neutral-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-primary-blue border border-deeper-blue px-6 py-2.5 text-sm font-semibold text-deep-ocean hover:bg-deeper-blue transition-colors"
            >
              Search
            </button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/products"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-soft-blue border border-deeper-blue px-5 py-2.5 text-sm font-semibold text-deep-ocean hover:bg-primary-blue transition-colors"
            >
              Browse All Products
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link
              href="/"
              className="min-h-[44px] inline-flex items-center rounded-lg border-2 border-crystal-silver px-5 py-2.5 text-sm font-semibold text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40 transition-colors"
            >
              Return Home
            </Link>
            <Link
              href="/contact"
              className="min-h-[44px] inline-flex items-center rounded-lg px-4 py-2.5 text-sm font-semibold text-deep-ocean hover:underline underline-offset-4"
            >
              Contact Support
            </Link>
          </div>
        </div>

        {popularProducts.length > 0 ? (
          <section className="mt-12" aria-label="Popular products">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl sm:text-2xl font-bold text-deep-ocean">Popular Products</h2>
              <Link
                href="/products"
                className="min-h-[44px] inline-flex items-center text-sm font-semibold text-deep-ocean hover:underline underline-offset-4"
              >
                View All
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {popularProducts.map((product) => (
                <ProductCard key={product.id} product={product} headingLevel="h3" />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
