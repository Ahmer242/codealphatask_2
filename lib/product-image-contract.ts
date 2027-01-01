import { z } from 'zod';

export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const PRODUCT_IMAGE_BUCKET = 'product-images';

export const productImageIdSchema = z.string().uuid();

export const productImageDeleteSchema = z.object({
  imageIds: z.array(productImageIdSchema).min(1).max(50),
}).strict();

export const productImageAltSchema = z.string().trim().max(500).optional();

export const productImageRecordSchema = z.object({
  id: z.string().uuid(),
  product_id: z.string().uuid(),
  path: z.string().nullable(),
  alt: z.string().nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  position: z.number().int().nonnegative().nullable(),
  is_primary: z.boolean().nullable(),
  blur_data_url: z.string().nullable(),
});

export const publicProductImageSchema = z.object({
  url: z.string().url(),
  alt: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  blurDataUrl: z.string().url(),
});

export type PublicProductImage = z.infer<typeof publicProductImageSchema>;

export type ProductImageDetail = PublicProductImage & {
  id: string;
  position: number;
  isPrimary: boolean;
};