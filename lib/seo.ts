import type { Metadata } from 'next';
import { absoluteSiteUrl } from '@/lib/site-url';

export const SITE_NAME = 'MIVESSORA';
export const SITE_LOCALE = 'en_PK';
export const DEFAULT_SITE_TITLE = 'MIVESSORA | Organic Skincare & Beauty Store Pakistan';
export const DEFAULT_SITE_DESCRIPTION =
  'Explore MIVESSORA organic skincare and beauty essentials in Pakistan. Review verified product details, PKR pricing, and shipping terms online.';

export const DEFAULT_OG_IMAGE_PATH = '/opengraph-image';
export const DEFAULT_OG_IMAGE = {
  url: DEFAULT_OG_IMAGE_PATH,
  width: 1200,
  height: 630,
  alt: 'MIVESSORA — Organic Skincare & Beauty Store Pakistan',
  type: 'image/png',
};

export const INDEX_ROBOTS: NonNullable<Metadata['robots']> = {
  index: true,
  follow: true,
};

export const NOINDEX_ROBOTS: NonNullable<Metadata['robots']> = {
  index: false,
  follow: false,
};

interface PageMetadataOptions {
  title: NonNullable<Metadata['title']>;
  description: string;
  path: string;
  canonicalPath?: string | false;
  robots?: Metadata['robots'];
  twitterCard?: 'summary' | 'summary_large_image';
  includeDefaultOgImage?: boolean;
}

function getTitleText(title: NonNullable<Metadata['title']>): string {
  if (typeof title === 'string') return title;
  if ('absolute' in title) return title.absolute;
  return title.default;
}

export function buildPageMetadata({
  title,
  description,
  path,
  canonicalPath,
  robots = INDEX_ROBOTS,
  twitterCard,
  includeDefaultOgImage = true,
}: PageMetadataOptions): Metadata {
  const titleText = getTitleText(title);
  const ogTitle = typeof title === 'string' ? `${title} | ${SITE_NAME}` : titleText;
  const canonical = canonicalPath === false ? undefined : (canonicalPath ?? path);

  return {
    title,
    description,
    robots,
    ...(canonical ? { alternates: { canonical } } : {}),
    openGraph: {
      title: ogTitle,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      type: 'website',
      ...(includeDefaultOgImage ? { images: [DEFAULT_OG_IMAGE] } : {}),
    },
    ...(twitterCard
      ? {
          twitter: {
            card: twitterCard,
            title: ogTitle,
            description,
            ...(includeDefaultOgImage ? { images: [absoluteSiteUrl(DEFAULT_OG_IMAGE_PATH)] } : {}),
          },
        }
      : {}),
  };
}

export function trimMetaText(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;

  const sliced = normalized.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cutoff = lastSpace >= Math.floor(maxLength * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${cutoff.replace(/[\s,.;:-]+$/, '')}…`;
}

function isPlaceholderDraftText(value: string | null | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^(?:DRAFT\s*[—-]\s*)?\[OWNER TO VERIFY/i.test(trimmed);
}

export interface ProductSeoSource {
  name: string;
  slug: string;
  brand?: string | null;
  category?: string | null;
  base_price: number;
  meta_title?: string | null;
  meta_description?: string | null;
  short_desc?: string | null;
  description?: string | null;
}

export function buildProductSeoTitle(product: ProductSeoSource): string {
  const explicit = product.meta_title?.trim();
  if (explicit) {
    return trimMetaText(explicit, 48);
  }

  const name = product.name.trim() || 'Skincare Product';
  const category = product.category?.trim();
  const priceText = Number.isFinite(Number(product.base_price))
    ? `Rs. ${Number(product.base_price).toLocaleString('en-PK')}`
    : '';

  const candidates = [
    category && priceText ? `${name} — ${category} (${priceText})` : '',
    category ? `${name} — ${category} Skincare` : '',
    priceText ? `${name} — Skincare (${priceText})` : '',
    `${name} — Skincare Pakistan`,
    name,
  ].filter(Boolean);

  const fitting = candidates.find((candidate) => candidate.length <= 48);
  return fitting ?? trimMetaText(name, 48);
}

export function buildProductSeoDescription(product: ProductSeoSource): string {
  const metaDesc = product.meta_description?.trim();
  if (metaDesc && !isPlaceholderDraftText(metaDesc)) {
    return trimMetaText(metaDesc, 160);
  }

  const shortDesc = product.short_desc?.trim();
  if (shortDesc && !isPlaceholderDraftText(shortDesc)) {
    return trimMetaText(shortDesc, 160);
  }

  const fullDesc = product.description?.trim();
  if (fullDesc && !isPlaceholderDraftText(fullDesc)) {
    return trimMetaText(fullDesc, 160);
  }

  const name = product.name.trim() || 'MIVESSORA product';
  const brand = product.brand?.trim() || SITE_NAME;
  const categoryPart = product.category?.trim() ? ` in ${product.category.trim()}` : '';
  const pricePart = Number.isFinite(Number(product.base_price))
    ? `, priced at Rs. ${Number(product.base_price).toLocaleString('en-PK')}`
    : '';

  return trimMetaText(
    `View ${name} by ${brand}${categoryPart}${pricePart}. Review current product details, sizes, and Pakistan delivery options before ordering online.`,
    160,
  );
}
