import 'server-only';

import { z } from 'zod';
import {
  PRODUCT_IMAGE_BUCKET,
  productImageRecordSchema,
  type ProductImageDetail,
  type PublicProductImage,
} from '@/lib/product-image-contract';
import { getServiceSupabase } from '@/lib/supabase/server';

export const PRODUCT_IMAGE_SELECT =
  'id, product_id, path, alt, width, height, position, is_primary, blur_data_url';

const existingImageSchema = z.object({
  id: z.string().uuid(),
  path: z.string().nullable(),
  blur_data_url: z.string().nullable(),
  position: z.number().int().nullable(),
  is_primary: z.boolean().nullable(),
});

const storagePathPattern = /^products\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/i;

export function getProductImagePublicUrl(path: string): string {
  if (!storagePathPattern.test(path)) {
    throw new Error('Invalid product image storage path.');
  }

  const url = getServiceSupabase()
    .storage
    .from(PRODUCT_IMAGE_BUCKET)
    .getPublicUrl(path)
    .data.publicUrl;

  if (new URL(url).protocol !== 'https:') {
    throw new Error('Product image URLs must use HTTPS.');
  }

  return url;
}

export function sanitizeProductImageUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.slice(0, 5).toLowerCase() === 'data:') return null;
  if (storagePathPattern.test(value)) return getProductImagePublicUrl(value);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) throw new Error('NEXT_PUBLIC_SUPABASE_URL is required.');

  try {
    const candidate = new URL(value);
    const storagePrefix = `/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/`;
    return candidate.protocol === 'https:' &&
      !candidate.username &&
      !candidate.password &&
      candidate.origin === new URL(supabaseUrl).origin &&
      candidate.pathname.startsWith(storagePrefix)
      ? candidate.toString()
      : null;
  } catch {
    return null;
  }
}

export function sanitizeOrderImageSnapshots(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeOrderImageSnapshots);
  if (typeof value !== 'object' || value === null) return value;

  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.order_items)) return value;

  return {
    ...record,
    order_items: record.order_items.map((item) => {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) return item;
      const orderItem = item as Record<string, unknown>;
      return {
        ...orderItem,
        product_image: sanitizeProductImageUrl(orderItem.product_image),
      };
    }),
  };
}

function getBlurUrl(value: string | null, fallbackUrl: string): string {
  if (!value || value.startsWith('data:')) return fallbackUrl;

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!baseUrl) throw new Error('NEXT_PUBLIC_SUPABASE_URL is required.');

  if (storagePathPattern.test(value)) return getProductImagePublicUrl(value);

  try {
    const candidate = new URL(value);
    const supabaseOrigin = new URL(baseUrl).origin;
    const publicBucketPrefix = `/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/`;

    return candidate.protocol === 'https:' &&
      candidate.origin === supabaseOrigin &&
      candidate.pathname.includes(publicBucketPrefix)
      ? candidate.toString()
      : fallbackUrl;
  } catch {
    return fallbackUrl;
  }
}

export function mapProductImageRows(
  value: unknown,
  productName: string,
): ProductImageDetail[] {
  const rows = z.array(productImageRecordSchema).parse(value ?? []);

  return rows
    .filter((row) => row.path !== null && row.width !== null && row.height !== null)
    .map((row) => {
      const path = row.path;
      if (!path) throw new Error('Product image path is missing.');

      const url = getProductImagePublicUrl(path);
      return {
        id: row.id,
        url,
        alt: row.alt?.trim() || productName,
        width: row.width ?? 1,
        height: row.height ?? 1,
        blurDataUrl: getBlurUrl(row.blur_data_url, url),
        position: row.position ?? 0,
        isPrimary: row.is_primary ?? false,
      };
    })
    .sort((left, right) => left.position - right.position);
}

export function toPrimaryProductImage(
  images: ProductImageDetail[],
): PublicProductImage | null {
  const primaryImage = images.find((image) => image.isPrimary) ?? images[0];
  if (!primaryImage) return null;

  return {
    url: primaryImage.url,
    alt: primaryImage.alt,
    width: primaryImage.width,
    height: primaryImage.height,
    blurDataUrl: primaryImage.blurDataUrl,
  };
}

export async function deleteProductImageRows(
  productId: string,
  imageIds: string[],
): Promise<void> {
  const supabase = getServiceSupabase();
  const uniqueIds = [...new Set(imageIds)];
  const { data, error } = await supabase
    .from('product_images')
    .select('id, path, blur_data_url, position, is_primary')
    .eq('product_id', productId)
    .in('id', uniqueIds);

  if (error) throw new Error(`Unable to load product images: ${error.message}`);

  const rows = z.array(existingImageSchema).parse(data ?? []);
  if (rows.length !== uniqueIds.length) {
    throw new Error('One or more selected images do not belong to this product.');
  }

  const { error: deleteError } = await supabase
    .from('product_images')
    .delete()
    .eq('product_id', productId)
    .in('id', uniqueIds);

  if (deleteError) throw new Error(`Unable to delete product image rows: ${deleteError.message}`);

  const { data: remainingData, error: remainingError } = await supabase
    .from('product_images')
    .select('id, path, blur_data_url, position, is_primary')
    .eq('product_id', productId)
    .order('position', { ascending: true });

  if (remainingError) {
    throw new Error(`Unable to inspect remaining product images: ${remainingError.message}`);
  }

  const remaining = z.array(existingImageSchema).parse(remainingData ?? []);
  const visibleImages = remaining.filter((image) => image.path !== null);
  if (!visibleImages.some((image) => image.is_primary)) {
    const nextPrimary = visibleImages[0];
    if (nextPrimary) {
      const { error: primaryError } = await supabase
        .from('product_images')
        .update({ is_primary: true })
        .eq('id', nextPrimary.id);

      if (primaryError) {
        throw new Error(`Unable to select a primary product image: ${primaryError.message}`);
      }
    }
  }

  const paths = rows.flatMap((image) => {
    const values = [image.path, image.blur_data_url].filter(
      (value): value is string => value !== null,
    );
    return values.flatMap((value) => {
      if (storagePathPattern.test(value)) return [value];

      try {
        const url = new URL(value);
        const prefix = `/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/`;
        if (url.protocol !== 'https:' || !url.pathname.includes(prefix)) return [];
        return [decodeURIComponent(url.pathname.slice(url.pathname.indexOf(prefix) + prefix.length))];
      } catch {
        return [];
      }
    });
  });

  if (paths.length > 0) {
    const { error: storageError } = await supabase.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .remove([...new Set(paths)]);

    if (storageError) {
      throw new Error(`Image rows were deleted but Storage cleanup failed: ${storageError.message}`);
    }
  }
}