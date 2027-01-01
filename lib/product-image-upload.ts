import 'server-only';

import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { z } from 'zod';
import { PRODUCT_IMAGE_BUCKET, PRODUCT_IMAGE_MAX_BYTES } from '@/lib/product-image-contract';
import { getServiceSupabase } from '@/lib/supabase/server';
import {
  mapProductImageRows,
  PRODUCT_IMAGE_SELECT,
} from '@/lib/supabase/product-images';

const supportedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

export class ProductImageUploadError extends Error {}

const productNameSchema = z.object({ name: z.string().trim().min(1) });
const currentImageSchema = z.object({
  position: z.number().int().nullable(),
  is_primary: z.boolean().nullable(),
});

function detectImageMimeType(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

async function convertToWebp(source: Buffer) {
  const converted = await sharp(source, {
    failOn: 'error',
    limitInputPixels: 40_000_000,
  })
    .rotate()
    .resize({ width: 3000, height: 3000, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82, effort: 4 })
    .toBuffer({ resolveWithObject: true });

  if (converted.data.length > PRODUCT_IMAGE_MAX_BYTES) {
    const reduced = await sharp(source, {
      failOn: 'error',
      limitInputPixels: 40_000_000,
    })
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 68, effort: 5 })
      .toBuffer({ resolveWithObject: true });

    if (reduced.data.length > PRODUCT_IMAGE_MAX_BYTES) {
      throw new Error('The processed WebP image exceeds the 5 MB limit.');
    }
    return reduced;
  }

  return converted;
}

export async function uploadProductImage(
  productId: string,
  file: File,
  altText?: string,
): Promise<ReturnType<typeof mapProductImageRows>[number]> {
  if (file.size < 1 || file.size > PRODUCT_IMAGE_MAX_BYTES) {
    throw new ProductImageUploadError('Image files must be larger than 0 bytes and no more than 5 MB.');
  }
  if (!supportedMimeTypes.has(file.type)) {
    throw new ProductImageUploadError('Only JPEG, PNG, and WebP image files are supported.');
  }

  const source = Buffer.from(await file.arrayBuffer());
  const detectedMimeType = detectImageMimeType(source);
  if (!detectedMimeType || detectedMimeType !== file.type) {
    throw new ProductImageUploadError('Image content does not match its declared JPEG, PNG, or WebP type.');
  }

  let converted: Awaited<ReturnType<typeof convertToWebp>>;
  let blurBuffer: Buffer;
  try {
    converted = await convertToWebp(source);
    blurBuffer = await sharp(converted.data)
      .resize({ width: 20, height: 20, fit: 'inside', withoutEnlargement: true })
      .blur(1.5)
      .webp({ quality: 24, effort: 4 })
      .toBuffer();
  } catch (error) {
    if (error instanceof Error && error.message === 'The processed WebP image exceeds the 5 MB limit.') {
      throw new ProductImageUploadError(error.message);
    }
    throw new ProductImageUploadError('The uploaded image could not be decoded or converted.');
  }

  if (blurBuffer.length >= 1024) {
    throw new ProductImageUploadError('Could not generate a blur placeholder smaller than 1 KB.');
  }

  const supabase = getServiceSupabase();
  const { data: productData, error: productError } = await supabase
    .from('products')
    .select('name')
    .eq('id', productId)
    .maybeSingle();

  if (productError) throw new Error(`Unable to verify product: ${productError.message}`);
  if (!productData) throw new Error('Product not found.');
  const { name: productName } = productNameSchema.parse(productData);

  const { data: existingData, error: existingError } = await supabase
    .from('product_images')
    .select('position, is_primary')
    .eq('product_id', productId);

  if (existingError) throw new Error(`Unable to inspect product images: ${existingError.message}`);
  const existingImages = z.array(currentImageSchema).parse(existingData ?? []);
  const position = existingImages.reduce(
    (max, image) => Math.max(max, image.position ?? -1),
    -1,
  ) + 1;
  const isPrimary = !existingImages.some((image) => image.is_primary === true);
  const imagePath = `products/${productId}/${randomUUID()}.webp`;
  const blurPath = `products/${productId}/${randomUUID()}.webp`;
  const imageUrl = supabase.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(imagePath).data.publicUrl;
  const blurUrl = supabase.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(blurPath).data.publicUrl;

  if (Buffer.byteLength(blurUrl, 'utf8') >= 1024) {
    throw new Error('The blur placeholder URL exceeds the 1 KB limit.');
  }

  const uploadedPaths: string[] = [];

  try {
    const { error: imageUploadError } = await supabase.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .upload(imagePath, converted.data, {
        cacheControl: '31536000, immutable',
        contentType: 'image/webp',
        upsert: false,
      });

    if (imageUploadError) throw new Error(`Image upload failed: ${imageUploadError.message}`);
    uploadedPaths.push(imagePath);

    const { error: blurUploadError } = await supabase.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .upload(blurPath, blurBuffer, {
        cacheControl: '31536000, immutable',
        contentType: 'image/webp',
        upsert: false,
      });

    if (blurUploadError) throw new Error(`Blur placeholder upload failed: ${blurUploadError.message}`);
    uploadedPaths.push(blurPath);

    const { data: insertedImage, error: insertError } = await supabase
      .from('product_images')
      .insert({
        product_id: productId,
        path: imagePath,
        url: imageUrl,
        alt: altText?.trim() || productName,
        width: converted.info.width,
        height: converted.info.height,
        position,
        is_primary: isPrimary,
        blur_data_url: blurUrl,
      })
      .select(PRODUCT_IMAGE_SELECT)
      .single();

    if (insertError) throw new Error(`Image metadata insert failed: ${insertError.message}`);

    const [image] = mapProductImageRows([insertedImage], productName);
    if (!image) throw new Error('Image metadata was saved but could not be read back.');

    return image;
  } catch (error) {
    if (uploadedPaths.length > 0) {
      const { error: cleanupError } = await supabase.storage
        .from(PRODUCT_IMAGE_BUCKET)
        .remove(uploadedPaths);

      if (cleanupError) {
        console.error('[product image upload] Storage cleanup failed', {
          productId,
          paths: uploadedPaths,
          message: cleanupError.message,
        });
      }
    }
    throw error;
  }
}