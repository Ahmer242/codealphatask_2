import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, TruckIcon, Package, RefreshCw, Headphones } from 'lucide-react';
import ProductCard from '@/components/product/ProductCard';
import Hero, { type HeroReviewSummary } from '@/components/home/hero/Hero';
import HomeReviewsSection from '@/components/home/HomeReviewsSection';
import AnnouncementMarquee from '@/components/ui/AnnouncementMarquee';
import { getApprovedProductReviews, getHomepageProducts } from '@/lib/supabase/db';
import { FREE_SHIPPING_THRESHOLD } from '@/lib/constants/config';
import {
  buildPageMetadata,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_TITLE,
} from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';
import { buildHomeJsonLdGraph } from '@/lib/structured-data';
import { reportError } from '@/lib/observability';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: { absolute: DEFAULT_SITE_TITLE },
  description: DEFAULT_SITE_DESCRIPTION,
  path: '/',
  twitterCard: 'summary_large_image',
  includeDefaultOgImage: false,
});

export default async function Home() {
  const allProducts = await getHomepageProducts();

  // Filter products by category sections
  const beautyBundles = allProducts.filter((p) => p.category === 'Beauty Bundles');
  const bestSellers = allProducts.filter((p) => p.category === 'Best Sellers');
  const featuredProducts = allProducts.filter((p) => p.category === 'Featured Products');
  const newArrivals = allProducts.filter((p) => p.category === 'New Arrivals');

  const fashWashProduct =
    allProducts.find((p) => p.slug.toLowerCase() === 'fashwash') ??
    allProducts.find((p) => p.name.toLowerCase().includes('fashwash')) ??
    allProducts[0];
  const fashWashHref = fashWashProduct ? `/products/${fashWashProduct.slug}` : '/products';

  let reviewSummary: HeroReviewSummary | null = null;
  if (fashWashProduct?.id) {
    try {
      const approvedReviews = await getApprovedProductReviews(fashWashProduct.id);
      if (approvedReviews.length > 0) {
        const sum = approvedReviews.reduce((acc, r) => acc + r.rating, 0);
        reviewSummary = {
          averageRating: sum / approvedReviews.length,
          count: approvedReviews.length,
        };
      }
    } catch (error) {
      reportError(error, {
        route: '/',
        source: 'homepage-review-summary',
      });
      reviewSummary = null;
    }
  }

  return (
    <div>
      <JsonLd data={buildHomeJsonLdGraph()} />
      {/* Frosted-Glass Cursor Reveal Hero */}
      <Hero fashWashHref={fashWashHref} reviewSummary={reviewSummary} />

      {/* Bundles Section */}
      <section id="bundles" className="py-10 sm:py-12 md:py-16 bg-ice-blue scroll-mt-24">
        <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="text-center mb-8 md:mb-12">
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-2 sm:mb-4">
                Beauty Bundles
              </h2>
              <p className="text-xs sm:text-sm md:text-base text-neutral-700 max-w-2xl mx-auto">
                Browse products grouped by their store category.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {beautyBundles.map((product) => (
                <ProductCard key={product.id} product={product} headingLevel="h3" />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-8 sm:py-10 md:py-12 bg-ivory border-b border-neutral-200">
        <h2 className="sr-only">Store Highlights</h2>
        <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 md:gap-8">
              <div className="flex items-start gap-3 sm:gap-4">
                <div className="p-2 sm:p-3 bg-primary-blue border border-deeper-blue rounded-lg flex-shrink-0">
                  <TruckIcon className="text-deep-ocean" size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm sm:text-base text-neutral-900 mb-0.5 sm:mb-1">Free Shipping</h3>
                  <p className="text-xs sm:text-sm text-neutral-600">{`On orders over Rs. ${FREE_SHIPPING_THRESHOLD.toLocaleString()}`}</p>
                </div>
              </div>

              <div className="flex items-start gap-3 sm:gap-4">
                <div className="p-2 sm:p-3 bg-primary-blue border border-deeper-blue rounded-lg flex-shrink-0">
                  <Package className="text-deep-ocean" size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm sm:text-base text-neutral-900 mb-0.5 sm:mb-1">Product Details</h3>
                  <p className="text-xs sm:text-sm text-neutral-600">Review product information before ordering</p>
                </div>
              </div>

              <div className="flex items-start gap-3 sm:gap-4">
                <div className="p-2 sm:p-3 bg-primary-blue border border-deeper-blue rounded-lg flex-shrink-0">
                  <RefreshCw className="text-deep-ocean" size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm sm:text-base text-neutral-900 mb-0.5 sm:mb-1">Returns &amp; Exchanges</h3>
                  <Link
                    href="/returns-exchanges"
                    className="text-xs text-neutral-600 underline underline-offset-2 sm:text-sm"
                  >
                    Review the current draft policy
                  </Link>
                </div>
              </div>

              <div className="flex items-start gap-3 sm:gap-4">
                <div className="p-2 sm:p-3 bg-primary-blue border border-deeper-blue rounded-lg flex-shrink-0">
                  <Headphones className="text-deep-ocean" size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm sm:text-base text-neutral-900 mb-0.5 sm:mb-1">Customer Support</h3>
                  <p className="text-xs sm:text-sm text-neutral-600">Contact us with your question</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Infinite Scrolling Announcement Marquee Band */}
      <AnnouncementMarquee />

      {/* Best Seller Section */}
      <section className="py-10 sm:py-12 md:py-16 bg-cream">
        <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6 md:mb-8">
              <div className="min-w-0">
                <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-1 sm:mb-2">Product Collection</h2>
                <p className="text-xs sm:text-sm md:text-base text-neutral-600">Browse products in this collection</p>
              </div>
              <Link
                href="/products"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-deeper-blue bg-soft-blue/40 px-6 py-2.5 text-xs font-medium text-deep-ocean transition-colors hover:bg-primary-blue focus:outline-none focus:ring-2 focus:ring-deep-ocean focus:ring-offset-2 sm:w-auto sm:text-sm motion-reduce:transition-none"
              >
                <ArrowRight size={18} aria-hidden="true" />
                View All
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {bestSellers.map((product) => (
                <ProductCard key={product.id} product={product} headingLevel="h3" />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Featured Products */}
      <section className="py-10 sm:py-12 md:py-16">
        <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6 md:mb-8">
              <div className="min-w-0">
                <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-1 sm:mb-2">Featured Products</h2>
                <p className="text-xs sm:text-sm md:text-base text-neutral-600">Browse products in this collection</p>
              </div>
              <Link
                href="/products"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-deeper-blue bg-soft-blue/40 px-6 py-2.5 text-xs font-medium text-deep-ocean transition-colors hover:bg-primary-blue focus:outline-none focus:ring-2 focus:ring-deep-ocean focus:ring-offset-2 sm:w-auto sm:text-sm motion-reduce:transition-none"
              >
                <ArrowRight size={18} aria-hidden="true" />
                View All
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {featuredProducts.map((product) => (
                <ProductCard key={product.id} product={product} headingLevel="h3" />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* New Arrivals */}
      <section className="py-10 sm:py-12 md:py-16 bg-cream">
        <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6 md:mb-8">
              <div className="min-w-0">
                <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-1 sm:mb-2">More Products</h2>
                <p className="text-xs sm:text-sm md:text-base text-neutral-600">View products listed in this collection</p>
              </div>
              <Link
                href="/products"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-deeper-blue bg-soft-blue/40 px-6 py-2.5 text-xs font-medium text-deep-ocean transition-colors hover:bg-primary-blue focus:outline-none focus:ring-2 focus:ring-deep-ocean focus:ring-offset-2 sm:w-auto sm:text-sm motion-reduce:transition-none"
              >
                <ArrowRight size={18} aria-hidden="true" />
                View All
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {newArrivals.map((product) => (
                <ProductCard key={product.id} product={product} headingLevel="h3" />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Customer Reviews Section - client component (fetches from API) */}
      <HomeReviewsSection />
    </div>
  );
}




