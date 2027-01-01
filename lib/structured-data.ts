import {
  FREE_SHIPPING_THRESHOLD,
  RETURN_POLICY_DAYS,
  STANDARD_SHIPPING_COST,
} from '@/lib/constants/config';
import { buildProductSeoDescription, SITE_NAME } from '@/lib/seo';
import { absoluteSiteUrl, getSiteUrl } from '@/lib/site-url';

export interface BreadcrumbEntry {
  name: string;
  href: string;
}

export interface StructuredProductVariant {
  id: string;
  sku: string;
  size?: string | null;
  color?: string | null;
  price: number;
  inventory_count: number;
  is_available?: boolean | null;
}

export interface StructuredProductReview {
  id: string;
  rating: number;
  title?: string | null;
  body?: string | null;
  created_at?: string | null;
  authorName?: string | null;
}

export interface StructuredProductInput {
  id: string;
  name: string;
  slug: string;
  brand?: string | null;
  category?: string | null;
  base_price: number;
  meta_description?: string | null;
  short_desc?: string | null;
  description?: string | null;
  images: string[];
  variants: StructuredProductVariant[];
  reviews?: StructuredProductReview[];
}

export interface FaqEntry {
  question: string;
  answer: string;
}

export interface JsonLdGraph {
  '@context': 'https://schema.org';
  '@graph': Array<Record<string, unknown>>;
}

const STORE_SOCIAL_LINKS = [
  'https://facebook.com/share/p/1BqdryfZvm',
  'https://www.instagram.com/skincare_MIVESSORA?igsi=YmQ3b3F0Y3Y2azVs',
];

const STORE_CONTACT_EMAIL = 'mivessora@gmail.com';

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function toAbsoluteUrl(pathOrUrl: string): string {
  if (/^https:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  return absoluteSiteUrl(pathOrUrl);
}

function formatPriceNumber(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Number(num.toFixed(2));
}

function buildOfferShippingDetails(price: number): Record<string, unknown> {
  const shippingFee = price >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_COST;
  return {
    '@type': 'OfferShippingDetails',
    shippingRate: {
      '@type': 'MonetaryAmount',
      value: shippingFee,
      currency: 'PKR',
    },
    shippingDestination: {
      '@type': 'DefinedRegion',
      addressCountry: 'PK',
    },
  };
}

function buildMerchantReturnPolicy(): Record<string, unknown> {
  return {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'PK',
    returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: RETURN_POLICY_DAYS,
  };
}

function buildProductOffer(
  price: number,
  productUrl: string,
  inStock: boolean,
): Record<string, unknown> {
  const normalizedPrice = formatPriceNumber(price);
  return {
    '@type': 'Offer',
    url: productUrl,
    priceCurrency: 'PKR',
    price: normalizedPrice,
    itemCondition: 'https://schema.org/NewCondition',
    availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    shippingDetails: buildOfferShippingDetails(normalizedPrice),
    hasMerchantReturnPolicy: buildMerchantReturnPolicy(),
  };
}

export function buildOrganizationJsonLd(): Record<string, unknown> {
  const siteOrigin = getSiteUrl().origin;
  return {
    '@type': 'Organization',
    '@id': `${siteOrigin}/#organization`,
    name: SITE_NAME,
    url: siteOrigin,
    logo: {
      '@type': 'ImageObject',
      url: absoluteSiteUrl('/images/logo.png'),
      width: 689,
      height: 257,
    },
    sameAs: STORE_SOCIAL_LINKS,
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: STORE_CONTACT_EMAIL,
      url: absoluteSiteUrl('/contact'),
      areaServed: 'PK',
      availableLanguage: 'English',
    },
  };
}

export function buildWebSiteJsonLd(): Record<string, unknown> {
  const siteOrigin = getSiteUrl().origin;
  return {
    '@type': 'WebSite',
    '@id': `${siteOrigin}/#website`,
    name: SITE_NAME,
    url: siteOrigin,
    publisher: {
      '@id': `${siteOrigin}/#organization`,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteOrigin}/search?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildHomeJsonLdGraph(): JsonLdGraph {
  return {
    '@context': 'https://schema.org',
    '@graph': [buildOrganizationJsonLd(), buildWebSiteJsonLd()],
  };
}

export function buildBreadcrumbListJsonLd(items: BreadcrumbEntry[]): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.name,
      item: toAbsoluteUrl(entry.href),
    })),
  };
}

export function buildListingJsonLdGraph(breadcrumbs: BreadcrumbEntry[]): JsonLdGraph {
  return {
    '@context': 'https://schema.org',
    '@graph': [buildBreadcrumbListJsonLd(breadcrumbs)],
  };
}

function buildReviewNodes(reviews: StructuredProductReview[]): {
  aggregateRating: Record<string, unknown>;
  review: Array<Record<string, unknown>>;
} | null {
  const validReviews = reviews.filter(
    (entry) => Number.isFinite(entry.rating) && entry.rating >= 1 && entry.rating <= 5,
  );
  if (validReviews.length === 0) return null;

  const totalRating = validReviews.reduce((sum, entry) => sum + entry.rating, 0);
  const averageRating = Number((totalRating / validReviews.length).toFixed(2));

  return {
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: averageRating,
      reviewCount: validReviews.length,
      bestRating: 5,
      worstRating: 1,
    },
    review: validReviews.map((entry) => {
      const reviewBody = entry.body?.trim();
      const reviewTitle = entry.title?.trim();
      const datePublished = entry.created_at
        ? new Date(entry.created_at).toISOString().split('T')[0]
        : undefined;

      return {
        '@type': 'Review',
        author: {
          '@type': 'Person',
          name: entry.authorName?.trim() || 'Customer',
        },
        reviewRating: {
          '@type': 'Rating',
          ratingValue: entry.rating,
          bestRating: 5,
          worstRating: 1,
        },
        ...(reviewTitle ? { name: reviewTitle } : {}),
        ...(reviewBody ? { reviewBody } : {}),
        ...(datePublished ? { datePublished } : {}),
      };
    }),
  };
}

export function buildProductEntityJsonLd(product: StructuredProductInput): Record<string, unknown> {
  const productUrl = absoluteSiteUrl(`/products/${product.slug}`);
  const description = buildProductSeoDescription(product);
  const brandName = product.brand?.trim() || SITE_NAME;
  const images =
    product.images.length > 0
      ? product.images.map(toAbsoluteUrl)
      : [absoluteSiteUrl('/opengraph-image')];

  const reviewNodes = buildReviewNodes(product.reviews ?? []);
  const variants = product.variants;

  if (variants.length > 1) {
    const variesBy: string[] = [];
    if (variants.some((variant) => Boolean(variant.size?.trim()))) {
      variesBy.push('https://schema.org/size');
    }
    if (variants.some((variant) => Boolean(variant.color?.trim()))) {
      variesBy.push('https://schema.org/color');
    }

    return {
      '@type': 'ProductGroup',
      '@id': `${productUrl}#product`,
      name: product.name,
      description,
      url: productUrl,
      productGroupID: product.id,
      brand: {
        '@type': 'Brand',
        name: brandName,
      },
      image: images,
      ...(variesBy.length > 0 ? { variesBy } : {}),
      hasVariant: variants.map((variant) => {
        const sizeLabel = variant.size?.trim() || '';
        const colorLabel = variant.color?.trim() || '';
        const variantLabels = [sizeLabel, colorLabel].filter(Boolean);
        const variantName =
          variantLabels.length > 0 ? `${product.name} (${variantLabels.join(', ')})` : product.name;
        const inStock = variant.is_available !== false && Number(variant.inventory_count) > 0;
        const variantPrice = Number.isFinite(Number(variant.price))
          ? Number(variant.price)
          : product.base_price;

        return {
          '@type': 'Product',
          name: variantName,
          description,
          sku: variant.sku,
          image: images,
          brand: {
            '@type': 'Brand',
            name: brandName,
          },
          ...(sizeLabel ? { size: sizeLabel } : {}),
          ...(colorLabel ? { color: colorLabel } : {}),
          offers: buildProductOffer(variantPrice, productUrl, inStock),
        };
      }),
      ...(reviewNodes ?? {}),
    };
  }

  const singleVariant = variants[0];
  const inStock = singleVariant
    ? singleVariant.is_available !== false && Number(singleVariant.inventory_count) > 0
    : false;
  const sku = singleVariant?.sku?.trim() || product.id;
  const price =
    singleVariant && Number.isFinite(Number(singleVariant.price))
      ? Number(singleVariant.price)
      : product.base_price;

  return {
    '@type': 'Product',
    '@id': `${productUrl}#product`,
    name: product.name,
    description,
    url: productUrl,
    sku,
    image: images,
    brand: {
      '@type': 'Brand',
      name: brandName,
    },
    ...(singleVariant?.size?.trim() ? { size: singleVariant.size.trim() } : {}),
    ...(singleVariant?.color?.trim() ? { color: singleVariant.color.trim() } : {}),
    offers: buildProductOffer(price, productUrl, inStock),
    ...(reviewNodes ?? {}),
  };
}

export function buildProductJsonLdGraph(
  product: StructuredProductInput,
  breadcrumbs: BreadcrumbEntry[],
): JsonLdGraph {
  return {
    '@context': 'https://schema.org',
    '@graph': [buildProductEntityJsonLd(product), buildBreadcrumbListJsonLd(breadcrumbs)],
  };
}

export function buildFaqJsonLd(faqs: FaqEntry[]): Record<string, unknown> | null {
  const validFaqs = faqs.filter((item) => item.question.trim() && item.answer.trim());
  if (validFaqs.length === 0) return null;

  return {
    '@type': 'FAQPage',
    mainEntity: validFaqs.map((item) => ({
      '@type': 'Question',
      name: item.question.trim(),
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer.trim(),
      },
    })),
  };
}
