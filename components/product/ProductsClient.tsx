import Link from 'next/link';
import { SearchX, AlertCircle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import ProductCard from '@/components/product/ProductCard';
import Breadcrumbs from '@/components/seo/Breadcrumbs';
import RefreshButton from '@/components/ui/RefreshButton';
import type { CatalogSort, PublicCatalogPage } from '@/lib/supabase/db';
import type { BreadcrumbEntry } from '@/lib/structured-data';

interface ProductsClientProps extends PublicCatalogPage {
  breadcrumbs?: BreadcrumbEntry[];
  query: string;
  selectedCategory: string;
  sort: CatalogSort;
  loadError?: boolean;
}

function getPageHref(
  page: number,
  query: string,
  category: string,
  sort: CatalogSort,
  pageSize: 12 | 24,
): string {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (category) params.set('category', category);
  if (sort !== 'featured') params.set('sort', sort);
  if (page !== 1) params.set('page', String(page));
  if (pageSize !== 24) params.set('perPage', String(pageSize));
  const search = params.toString();
  return search ? `/products?${search}` : '/products';
}

export default function ProductsClient({
  items,
  categories,
  total,
  page,
  pageSize,
  totalPages,
  breadcrumbs = [],
  query,
  selectedCategory,
  sort,
  loadError = false,
}: ProductsClientProps) {
  const firstItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, total);

  return (
    <div className="min-h-screen bg-ivory">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 py-6 sm:py-8">
        <Breadcrumbs items={breadcrumbs} className="mb-4" />
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 md:mb-8 gap-4">
          <div className="flex-1">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-1 sm:mb-2">All Products</h1>
            <p className="text-neutral-600 text-sm sm:text-base">
              Showing <span className="font-semibold text-neutral-900">{firstItem}-{lastItem}</span> of {total} products
            </p>
          </div>

          <form method="get" action="/products" className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-4">
            <label className="sr-only" htmlFor="catalog-search">Search products</label>
            <input
              id="catalog-search"
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search products"
              className="col-span-2 rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-deep-ocean sm:col-span-1"
            />
            <label className="sr-only" htmlFor="catalog-category">Filter by category</label>
            <select
              id="catalog-category"
              name="category"
              defaultValue={selectedCategory}
              className="min-w-0 rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-deep-ocean"
            >
              <option value="">All categories</option>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
            <label className="sr-only" htmlFor="catalog-sort">Sort products</label>
            <select
              id="catalog-sort"
              name="sort"
              defaultValue={sort}
              className="min-w-0 rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-deep-ocean"
            >
              <option value="featured">Featured</option>
              <option value="newest">Newest</option>
              <option value="price-low">Price: Low to High</option>
              <option value="price-high">Price: High to Low</option>
              <option value="name">Name: A to Z</option>
            </select>
            <label className="sr-only" htmlFor="catalog-page-size">Products per page</label>
            <select
              id="catalog-page-size"
              name="perPage"
              defaultValue={String(pageSize)}
              className="min-w-0 rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-deep-ocean"
            >
              <option value="12">12 per page</option>
              <option value="24">24 per page</option>
            </select>
            <button
              type="submit"
              className="col-span-2 min-h-11 rounded-lg bg-primary-blue border border-deeper-blue px-4 py-2.5 text-sm font-semibold text-deep-ocean transition-colors hover:bg-deeper-blue focus:outline-none focus:ring-2 focus:ring-deep-ocean focus:ring-offset-2 sm:col-span-4"
            >
              Apply filters
            </button>
          </form>
        </div>

        {loadError ? (
          <Card role="alert" className="p-8 sm:p-12 text-center border-red-200 bg-red-50/40">
            <AlertCircle className="mx-auto mb-3 h-10 w-10 text-red-600" aria-hidden="true" />
            <h2 className="text-lg sm:text-xl font-bold text-neutral-900 mb-2">
              Unable to load products
            </h2>
            <p className="text-neutral-700 mb-6 text-sm sm:text-base max-w-md mx-auto">
              We had trouble reaching the catalog right now. Please check your connection and try again.
            </p>
            <RefreshButton label="Retry" />
          </Card>
        ) : items.length === 0 ? (
          <Card className="p-8 sm:p-12 text-center">
            <SearchX className="mx-auto mb-3 h-10 w-10 text-neutral-600" aria-hidden="true" />
            <h2 className="text-lg sm:text-xl font-bold text-neutral-900 mb-2">
              {query
                ? `No search results for "${query}"`
                : selectedCategory
                  ? 'No products match these filters'
                  : 'No products are currently available'}
            </h2>
            <p className="text-neutral-600 mb-6 text-sm sm:text-base max-w-lg mx-auto">
              {query
                ? 'Try a shorter or broader term, or explore an available category below.'
                : selectedCategory
                  ? 'Try removing your active category filter or browsing all products.'
                  : 'Please check back soon as new skincare items are added.'}
            </p>
            {query && categories.length > 0 ? (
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
            {(query || selectedCategory) && (
              <Link
                href="/products"
                className="min-h-[44px] inline-flex items-center justify-center rounded-lg bg-primary-blue border border-deeper-blue px-5 py-2.5 text-sm font-semibold text-deep-ocean hover:bg-deeper-blue transition-colors"
              >
                Clear filters
              </Link>
            )}
          </Card>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <nav aria-label="Product pages" className="mt-8 flex items-center justify-center gap-4">
            {page > 1 ? (
              <Link
                href={getPageHref(page - 1, query, selectedCategory, sort, pageSize)}
                className="min-h-[44px] inline-flex items-center rounded-lg border border-crystal-silver bg-white px-4 py-2 text-sm font-medium text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40"
              >
                Previous
              </Link>
            ) : <span className="px-4 py-2 text-sm text-neutral-600">Previous</span>}
            <span className="text-sm text-neutral-600">Page {page} of {totalPages}</span>
            {page < totalPages ? (
              <Link
                href={getPageHref(page + 1, query, selectedCategory, sort, pageSize)}
                className="min-h-[44px] inline-flex items-center rounded-lg border border-crystal-silver bg-white px-4 py-2 text-sm font-medium text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40"
              >
                Next
              </Link>
            ) : <span className="px-4 py-2 text-sm text-neutral-600">Next</span>}
          </nav>
        )}
      </div>
    </div>
  );
}
