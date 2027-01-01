import { Suspense } from 'react';
import type { Metadata } from 'next';
import ProductDetailClient from '@/components/product/ProductDetailClient';
import ProductReviewsSection from '@/components/product/ProductReviewsSection';
import RelatedProductsSection from '@/components/product/RelatedProductsSection';
import {
  ProductReviewsSkeleton,
  RelatedProductsSkeleton,
} from '@/components/ui/PageSkeletons';
import JsonLd from '@/components/seo/JsonLd';
import { getApprovedProductReviews, getProductBySlug, getPublicProductSlugs } from '@/lib/supabase/db';
import { reportError } from '@/lib/observability';
import type { ProductImageDetail } from '@/lib/product-image-contract';
import {
  buildProductSeoDescription,
  buildProductSeoTitle,
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_PATH,
  INDEX_ROBOTS,
  SITE_LOCALE,
  SITE_NAME,
} from '@/lib/seo';
import { absoluteSiteUrl } from '@/lib/site-url';
import {
  buildProductJsonLdGraph,
  type BreadcrumbEntry,
  type StructuredProductVariant,
} from '@/lib/structured-data';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';
export const dynamicParams = true;

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  try {
    const slugs = await getPublicProductSlugs();
    return slugs.map((slug) => ({ slug }));
  } catch (error) {
    console.error(
      '[ProductPage] Unable to load static product slugs',
      error instanceof Error ? error.message : 'Unknown catalog error',
    );
    return [];
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug?: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (!slug) notFound();

  const product = await getProductBySlug(slug);
  if (!product || product.is_active === false) {
    notFound();
  }

  const title = buildProductSeoTitle(product);
  const description = buildProductSeoDescription(product);
  const fullOgTitle = `${title} | ${SITE_NAME}`;
  const canonicalPath = `/products/${product.slug}`;
  const productImages = (Array.isArray(product.images) ? product.images : []) as ProductImageDetail[];
  const primaryImage =
    productImages.find((image) => image.isPrimary) ?? productImages[0] ?? null;
  const ogImage = primaryImage
    ? {
        url: primaryImage.url,
        width: primaryImage.width,
        height: primaryImage.height,
        alt: primaryImage.alt || product.name,
      }
    : DEFAULT_OG_IMAGE;
  const twitterImageUrl = primaryImage ? primaryImage.url : absoluteSiteUrl(DEFAULT_OG_IMAGE_PATH);

  return {
    title,
    description,
    robots: INDEX_ROBOTS,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      title: fullOgTitle,
      description,
      url: canonicalPath,
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullOgTitle,
      description,
      images: [twitterImageUrl],
    },
    other: {
      'og:type': 'product',
      'product:price:amount': Number(product.base_price).toFixed(2),
      'product:price:currency': 'PKR',
    },
  };
}

async function ProductJsonLdAsync({
  productId,
  name,
  slug,
  brand,
  category,
  basePrice,
  metaDescription,
  shortDesc,
  description,
  images,
  variants,
  breadcrumbs,
}: {
  productId: string;
  name: string;
  slug: string;
  brand: string;
  category: string;
  basePrice: number;
  metaDescription?: string | null;
  shortDesc?: string | null;
  description?: string | null;
  images: string[];
  variants: StructuredProductVariant[];
  breadcrumbs: BreadcrumbEntry[];
}) {
  let reviews: Awaited<ReturnType<typeof getApprovedProductReviews>> = [];
  try {
    reviews = await getApprovedProductReviews(productId);
  } catch (error) {
    reportError(error, { route: `/products/${slug}`, source: 'product-jsonld-reviews' });
    reviews = [];
  }

  const jsonLdGraph = buildProductJsonLdGraph(
    {
      id: productId,
      name,
      slug,
      brand,
      category,
      base_price: basePrice,
      meta_description: metaDescription,
      short_desc: shortDesc,
      description,
      images,
      variants,
      reviews,
    },
    breadcrumbs,
  );

  return <JsonLd data={jsonLdGraph} />;
}

export default async function ProductPage({ params }: { params: Promise<{ slug?: string }> }) {
  const { slug } = await params;

  if (!slug) notFound();

  const product = await getProductBySlug(slug);
  if (!product || product.is_active === false) {
    notFound();
  }

  const productImages = (Array.isArray(product.images) ? product.images : []) as ProductImageDetail[];
  const productVariants = (Array.isArray(product.variants) ? product.variants : []) as StructuredProductVariant[];
  const category = typeof product.category === 'string' ? product.category.trim() : '';

  const breadcrumbs: BreadcrumbEntry[] = [
    { name: 'Home', href: '/' },
    { name: 'All Products', href: '/products' },
    ...(category
      ? [{ name: category, href: `/products?category=${encodeURIComponent(category)}` }]
      : []),
    { name: product.name, href: `/products/${product.slug}` },
  ];

  return (
    <>
      <Suspense fallback={null}>
        <ProductJsonLdAsync
          productId={product.id}
          name={product.name}
          slug={product.slug}
          brand={product.brand}
          category={category}
          basePrice={Number(product.base_price)}
          metaDescription={product.meta_description}
          shortDesc={product.short_desc}
          description={product.description}
          images={productImages.map((image) => image.url)}
          variants={productVariants}
          breadcrumbs={breadcrumbs}
        />
      </Suspense>
      <ProductDetailClient
        product={product}
        variants={product.variants || []}
        breadcrumbs={breadcrumbs}
        reviewsSlot={
          <Suspense fallback={<ProductReviewsSkeleton />}>
            <ProductReviewsSection productId={product.id} productSlug={product.slug} />
          </Suspense>
        }
        relatedSlot={
          <Suspense fallback={<RelatedProductsSkeleton />}>
            <RelatedProductsSection productId={product.id} category={category} />
          </Suspense>
        }
      />
    </>
  );
}