import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPrice(price: number): string {
  const num = Number(price) || 0;
  const formatted = new Intl.NumberFormat('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
  return `Rs.${formatted}`;
}

export function formatDate(date: string): string {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/--+/g, '-')
    .trim();
}

export function calculateDiscount(originalPrice: number, salePrice: number): number {
  return Math.round(((originalPrice - salePrice) / originalPrice) * 100);
}

export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength) + '...';
}

export function debounce<TArgs extends unknown[]>(
  func: (...args: TArgs) => void,
  wait: number
): (...args: TArgs) => void {
  let timeout: NodeJS.Timeout;
  return (...args: TArgs) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

/**
 * Get a proper slug for a product, generating one from the name if needed
 */
export function getProductSlug(product: { slug?: string; name?: string; id?: string }): string {
  if (product.slug && product.slug.trim()) {
    return product.slug;
  }
  if (product.name) {
    return generateSlug(product.name);
  }
  return product.id || 'product';
}

export function getOrderStatusColor(status: string): string {
  const colors: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800',
    confirmed: 'bg-blue-100 text-blue-800',
    processing: 'bg-indigo-100 text-indigo-800',
    shipped: 'bg-purple-100 text-purple-800',
    delivered: 'bg-green-100 text-green-800',
    cancelled: 'bg-red-100 text-red-800',
  };
  return colors[status] || 'bg-gray-100 text-gray-800';
}

export function validateEmail(email: string): boolean {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}

export function generateOrderNumber(): string {
  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 10000);
  return `ORD-${timestamp}-${random}`;
}

export interface ProductImageSource {
  url: string;
  alt: string;
  blurDataUrl?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeProductImageUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048 || value.startsWith('data:') || value.startsWith('blob:')) {
    return null;
  }
  if (value.startsWith('/') && !value.startsWith('//')) return value;

  try {
    const candidate = new URL(value);
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    return candidate.protocol === 'https:' &&
      supabaseUrl &&
      candidate.origin === new URL(supabaseUrl).origin
      ? candidate.toString()
      : null;
  } catch {
    return null;
  }
}

function imageFromProduct(value: unknown): ProductImageSource | null {
  if (!isRecord(value)) return null;

  const candidates = [
    ...(Array.isArray(value.images) ? value.images : []),
    value.image,
  ];
  for (const candidate of candidates) {
    const image = isRecord(candidate) ? candidate : null;
    const url = safeProductImageUrl(image ? image.url : candidate);
    if (!url || url === '/placeholder.png') continue;

    const blurDataUrl = image ? safeProductImageUrl(image.blurDataUrl) : null;
    return {
      url,
      alt: typeof image?.alt === 'string' ? image.alt.trim() : '',
      ...(blurDataUrl ? { blurDataUrl } : {}),
    };
  }
  return null;
}

/** Resolves a product image without allowing legacy inline data URLs through. */
export function getProductImage(
  product: unknown,
  allProducts: unknown[] = [],
): ProductImageSource | null {
  const primaryImage = imageFromProduct(product);
  if (primaryImage) return primaryImage;
  if (!isRecord(product)) return null;

  const match = allProducts.find((candidate) =>
    isRecord(candidate) &&
    ((product.id !== undefined && candidate.id === product.id) ||
      (product.slug !== undefined && candidate.slug === product.slug)),
  );
  return imageFromProduct(match);
}

export function getProductImageSrc(product: unknown, allProducts: unknown[] = []): string {
  return getProductImage(product, allProducts)?.url ?? '/placeholder.png';
}

/**
 * Smoothly scrolls the page to the first form field that has a validation error
 * and places cursor focus on that input element.
 *
 * @param errors Object containing validation error messages keyed by field name
 * @param fieldOrder Optional array specifying the visual top-to-bottom order of field names
 * @param headerOffset Offset in pixels to account for fixed/sticky headers (default: 100)
 */
export function scrollToAndFocusFirstError(
  errors: Record<string, string>,
  fieldOrder?: string[],
  headerOffset: number = 100
): void {
  if (typeof window === 'undefined') return;

  const errorKeys = Object.keys(errors).filter((key) => Boolean(errors[key]));
  if (errorKeys.length === 0) return;

  // Determine first field name based on visual layout order or error keys
  let targetFieldName: string | undefined;

  if (fieldOrder && fieldOrder.length > 0) {
    targetFieldName = fieldOrder.find((fieldName) => Boolean(errors[fieldName]));
  }

  if (!targetFieldName) {
    targetFieldName = errorKeys[0];
  }

  if (!targetFieldName) return;

  // Search for element by name, id, or data-field attribute
  const selector = `[name="${targetFieldName}"], #${targetFieldName}, [data-field="${targetFieldName}"]`;
  const element = document.querySelector<HTMLElement>(selector);

  if (!element) return;

  // Compute scroll offset position considering page scroll and header offset
  const elementRect = element.getBoundingClientRect();
  const absoluteElementTop = elementRect.top + window.pageYOffset;
  const targetScrollTop = Math.max(0, absoluteElementTop - headerOffset);

  window.scrollTo({
    top: targetScrollTop,
    behavior: 'smooth',
  });

  // Focus input field so user can start typing immediately
  const focusableTarget =
    element.matches('input, select, textarea, button, [tabindex]')
      ? element
      : element.querySelector<HTMLElement>('input, select, textarea, button, [tabindex]') || element;

  setTimeout(() => {
    focusableTarget.focus({ preventScroll: true });
  }, 250);
}

