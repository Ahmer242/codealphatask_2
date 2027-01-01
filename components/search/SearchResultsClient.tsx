'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, SearchX } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import ProductCard from '@/components/product/ProductCard';
import Breadcrumbs from '@/components/seo/Breadcrumbs';
import RefreshButton from '@/components/ui/RefreshButton';
import {
  SEARCH_MAX_QUERY_LENGTH,
  type SearchProductHit,
} from '@/lib/search-contract';
import type { PublicCatalogProduct } from '@/lib/supabase/db';
import type { BreadcrumbEntry } from '@/lib/structured-data';

interface SearchResultsClientProps {
  query: string;
  items: SearchProductHit[];
  total: number;
  page: number;
  pageSize: number;
  categories: string[];
  popularProducts: PublicCatalogProduct[];
  breadcrumbs: BreadcrumbEntry[];
  loadError?: boolean;
}

function getSearchPageHref(query: string, page: number): string {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  return qs ? `/search?${qs}` : '/search';
}

export default function SearchResultsClient({
  query,
  items,
  total,
  page,
  pageSize,
  categories,
  popularProducts,
  breadcrumbs,
  loadError = false,
}: SearchResultsClientProps) {
  const router = useRouter();
  const [inputValue, setInputValue] = useState(query);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const firstItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, total);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = inputValue.trim().slice(0, SEARCH_MAX_QUERY_LENGTH);
    router.push(cleaned ? `/search?q=${encodeURIComponent(cleaned)}` : '/search');
  };

  return (
    <div className="min-h-screen bg-ivory">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 py-6 sm:py-8">
        <Breadcrumbs items={breadcrumbs} className="mb-4" />

        <div className="mb-6 md:mb-8">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-2">
            {query ? `Search: "${query}"` : 'Search Products'}
          </h1>
          {query ? (
            <p className="text-neutral-600 text-sm sm:text-base">
              {total === 0
                ? '0 matching products found.'
                : `Showing ${firstItem}-${lastItem} of ${total} matching ${total === 1 ? 'product' : 'products'}`}
            </p>
          ) : (
            <p className="text-neutral-600 text-sm sm:text-base">
              Search by product name, brand, or category across MIVESSORA Pakistan.
            </p>
          )}

          <form
            onSubmit={handleSubmit}
            action="/search"
            method="get"
            role="search"
            aria-label="Search store products"
            className="mt-4 flex flex-col sm:flex-row gap-2.5 max-w-2xl"
          >
            <label htmlFor="search-page-input" className="sr-only">
              Search products
            </label>
            <div className="relative flex-1">
              <Search
                size={18}
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-600 pointer-events-none"
              />
              <input
                id="search-page-input"
                type="search"
                name="q"
                maxLength={SEARCH_MAX_QUERY_LENGTH}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Search e.g. FashWash, MIVESSORA..."
                className="w-full min-h-[44px] rounded-lg border border-neutral-300 bg-white pl-10 pr-4 py-2.5 text-sm text-deep-ocean placeholder:text-neutral-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-primary-blue border border-deeper-blue px-6 py-2.5 text-sm font-semibold text-deep-ocean hover:bg-deeper-blue transition-colors"
            >
              Search
            </button>
            {query ? (
              <Link
                href="/search"
                className="min-h-[44px] inline-flex items-center justify-center rounded-lg border-2 border-crystal-silver bg-white px-4 py-2.5 text-sm font-semibold text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40 transition-colors"
              >
                Clear
              </Link>
            ) : null}
          </form>
        </div>

        {loadError ? (
          <Card role="alert" className="p-8 sm:p-12 text-center border-red-200 bg-red-50/40">
            <h2 className="text-lg sm:text-xl font-bold text-neutral-900 mb-2">
              Search is temporarily unavailable
            </h2>
            <p className="text-neutral-700 mb-6 text-sm sm:text-base max-w-md mx-auto">
              We could not complete your search right now. Please try again.
            </p>
            <RefreshButton label="Retry" />
          </Card>
        ) : !query ? (
          <div className="space-y-8">
            {popularProducts.length > 0 ? (
              <section aria-label="Available products">
                <h2 className="text-xl font-bold text-neutral-900 mb-4">Popular Products</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                  {popularProducts.map((product) => (
                    <ProductCard key={product.id} product={product} headingLevel="h3" />
                  ))}
                </div>
              </section>
            ) : (
              <Card className="p-8 text-center">
                <p className="text-neutral-600 text-sm sm:text-base">
                  Enter a keyword above to search our skincare catalog.
                </p>
              </Card>
            )}
          </div>
        ) : items.length === 0 ? (
          <div className="space-y-10">
            <Card className="p-8 sm:p-12 text-center">
              <SearchX className="mx-auto mb-3 h-10 w-10 text-neutral-600" aria-hidden="true" />
              <h2 className="text-lg sm:text-xl font-bold text-neutral-900 mb-2">
                No results found for &quot;{query}&quot;
              </h2>
              <p className="text-neutral-600 mb-6 text-sm sm:text-base max-w-lg mx-auto">
                Try checking your spelling, searching with fewer words, or browsing one of our available store categories.
              </p>

              {categories.length > 0 ? (
                <div className="mb-6 flex flex-wrap items-center justify-center gap-2">
                  {categories.map((category) => (
                    <Link
                      key={category}
                      href={`/products?category=${encodeURIComponent(category)}`}
                      className="min-h-[44px] inline-flex items-center rounded-full border border-crystal-silver bg-white px-4 py-1.5 text-sm font-medium text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40 transition-colors"
                    >
                      {category}
                    </Link>
                  ))}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/search"
                  className="min-h-[44px] inline-flex items-center justify-center rounded-lg bg-primary-blue border border-deeper-blue px-5 py-2.5 text-sm font-semibold text-deep-ocean hover:bg-deeper-blue transition-colors"
                >
                  Clear search
                </Link>
                <Link
                  href="/products"
                  className="min-h-[44px] inline-flex items-center justify-center rounded-lg border-2 border-crystal-silver bg-white px-5 py-2.5 text-sm font-semibold text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40 transition-colors"
                >
                  Browse All Products
                </Link>
              </div>
            </Card>

            {popularProducts.length > 0 ? (
              <section aria-label="Suggested products">
                <h2 className="text-xl font-bold text-neutral-900 mb-4">Available Products</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                  {popularProducts.map((product) => (
                    <ProductCard key={product.id} product={product} headingLevel="h3" />
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {items.map((product) => (
                <ProductCard key={product.id} product={product} headingLevel="h2" />
              ))}
            </div>

            {totalPages > 1 ? (
              <nav aria-label="Search result pages" className="mt-8 flex items-center justify-center gap-4">
                {page > 1 ? (
                  <Link
                    href={getSearchPageHref(query, page - 1)}
                    className="min-h-[44px] inline-flex items-center rounded-lg border border-crystal-silver bg-white px-4 py-2 text-sm font-medium text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40"
                  >
                    Previous
                  </Link>
                ) : (
                  <span className="px-4 py-2 text-sm text-neutral-600">Previous</span>
                )}
                <span className="text-sm text-neutral-600">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages ? (
                  <Link
                    href={getSearchPageHref(query, page + 1)}
                    className="min-h-[44px] inline-flex items-center rounded-lg border border-crystal-silver bg-white px-4 py-2 text-sm font-medium text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40"
                  >
                    Next
                  </Link>
                ) : (
                  <span className="px-4 py-2 text-sm text-neutral-600">Next</span>
                )}
              </nav>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
