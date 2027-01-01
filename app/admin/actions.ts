'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { z } from 'zod';
import { recordAdminAuditLog, requireAdminUser } from '@/lib/admin-auth';
import {
  createProduct,
  createProductVariants,
  deleteProduct,
  getProductById,
  updateProduct,
  updateProductVariants,
} from '@/lib/supabase/db';
import { getServiceSupabase } from '@/lib/supabase/server';
import { generateSlug } from '@/lib/utils';

export interface AdminActionResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

const uuidSchema = z.string().uuid('Invalid identifier.');
const contentListSchema = z.array(z.string().trim().min(1).max(240)).max(30);

const toggleProductActiveSchema = z.object({
  productId: uuidSchema,
  isActive: z.boolean(),
});

const adjustVariantInventorySchema = z
  .object({
    variantId: uuidSchema,
    productId: uuidSchema,
    inventoryCount: z.coerce.number().int().min(0).max(100_000),
    price: z.coerce.number().finite().min(0).optional(),
    comparePrice: z.coerce.number().finite().min(0).nullable().optional(),
    isAvailable: z.boolean().optional(),
  })
  .refine(
    (d) =>
      d.comparePrice === undefined ||
      d.comparePrice === null ||
      d.price === undefined ||
      d.comparePrice >= d.price,
    { message: 'Compare-at price must be greater than or equal to variant price.' },
  );

const updateOrderStatusSchema = z.object({
  orderId: uuidSchema,
  status: z.enum([
    'pending',
    'confirmed',
    'processing',
    'shipped',
    'delivered',
    'cancelled',
    'refunded',
  ]),
  paymentStatus: z.enum(['pending', 'completed', 'failed', 'refunded']).optional(),
  notes: z.string().max(500).nullable().optional(),
});

const moderateReviewSchema = z.object({
  reviewId: uuidSchema,
  productId: uuidSchema,
  action: z.enum(['approve', 'reject', 'delete']),
});

const upsertProductActionSchema = z
  .object({
    id: uuidSchema.optional(),
    name: z.string().trim().min(1).max(200),
    brand: z.string().trim().max(120).optional().default('MIVESSORA'),
    category: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(10_000),
    shortDesc: z.string().trim().max(500).optional().default(''),
    benefits: contentListSchema.optional().default([]),
    ingredients: z.string().trim().max(4_000).optional().default(''),
    howToUse: z.string().trim().max(2_000).optional().default(''),
    skinTypes: contentListSchema.optional().default([]),
    volume: z.string().trim().max(200).optional().default(''),
    ph: z.string().trim().max(200).optional().default(''),
    shelfLife: z.string().trim().max(300).optional().default(''),
    certifications: contentListSchema.optional().default([]),
    warnings: z.string().trim().max(2_000).optional().default(''),
    basePrice: z.number().finite().min(0),
    comparePrice: z.number().finite().min(0).nullable().optional(),
    sku: z.string().trim().min(1).max(100),
    inventory: z.number().int().min(0),
    selectedSizes: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
    isActive: z.boolean().default(false),
  })
  .refine(
    (d) => d.comparePrice === undefined || d.comparePrice === null || d.comparePrice >= d.basePrice,
    { message: 'Compare-at price must be greater than or equal to base price.' },
  );

function revalidateCatalogCaches(slug?: string | null) {
  revalidateTag('products', 'max');
  if (slug) {
    revalidateTag(`product:${slug}`, 'max');
    revalidatePath(`/products/${slug}`);
  }
  revalidatePath('/products');
  revalidatePath('/search');
  revalidatePath('/');
}

export async function toggleProductActiveAction(
  input: z.infer<typeof toggleProductActiveSchema>,
): Promise<AdminActionResult<{ id: string; is_active: boolean }>> {
  const admin = await requireAdminUser();
  const parsed = toggleProductActiveSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid input.' };
  }

  try {
    const updated = await updateProduct(parsed.data.productId, { is_active: parsed.data.isActive });
    await recordAdminAuditLog({
      actorUserId: admin.id,
      actorEmail: admin.email,
      action: parsed.data.isActive ? 'product.publish' : 'product.unpublish',
      entityType: 'product',
      entityId: parsed.data.productId,
      details: { slug: updated.slug, is_active: parsed.data.isActive },
    });
    revalidateCatalogCaches(updated.slug);
    revalidatePath('/admin/products');
    return { success: true, data: { id: updated.id, is_active: Boolean(updated.is_active) } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to update product status.',
    };
  }
}

export async function adjustVariantInventoryAction(
  input: z.infer<typeof adjustVariantInventorySchema>,
): Promise<AdminActionResult<{ id: string; inventory_count: number }>> {
  const admin = await requireAdminUser();
  const parsed = adjustVariantInventorySchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid inventory update.' };
  }

  try {
    const supabase = getServiceSupabase();
    const updateFields: Record<string, unknown> = {
      inventory_count: parsed.data.inventoryCount,
    };
    if (parsed.data.price !== undefined) updateFields.price = parsed.data.price;
    if (parsed.data.comparePrice !== undefined) updateFields.compare_price = parsed.data.comparePrice;
    if (parsed.data.isAvailable !== undefined) updateFields.is_available = parsed.data.isAvailable;

    const { data, error } = await supabase
      .from('product_variants')
      .update(updateFields)
      .eq('id', parsed.data.variantId)
      .eq('product_id', parsed.data.productId)
      .select('id, sku, inventory_count')
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Variant not found.' };
    }

    const parent = await getProductById(parsed.data.productId);
    await recordAdminAuditLog({
      actorUserId: admin.id,
      actorEmail: admin.email,
      action: 'variant.inventory_adjust',
      entityType: 'product_variant',
      entityId: data.id,
      details: {
        productId: parsed.data.productId,
        sku: data.sku,
        inventory_count: data.inventory_count,
      },
    });
    revalidateCatalogCaches(parent?.slug);
    revalidatePath('/admin/products');
    return { success: true, data: { id: data.id, inventory_count: data.inventory_count } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to adjust inventory.',
    };
  }
}

export async function updateOrderStatusAction(
  input: z.infer<typeof updateOrderStatusSchema>,
): Promise<AdminActionResult<{ id: string; status: string }>> {
  const admin = await requireAdminUser();
  const parsed = updateOrderStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid order status.' };
  }

  try {
    const supabase = getServiceSupabase();
    const updatePayload: Record<string, unknown> = {
      status: parsed.data.status,
    };
    if (parsed.data.paymentStatus !== undefined) {
      updatePayload.payment_status = parsed.data.paymentStatus;
    }
    if (parsed.data.notes !== undefined) {
      updatePayload.notes = parsed.data.notes;
    }

    const { data, error } = await supabase
      .from('orders')
      .update(updatePayload)
      .eq('id', parsed.data.orderId)
      .select('id, order_number, status, payment_status')
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Order not found.' };
    }

    await recordAdminAuditLog({
      actorUserId: admin.id,
      actorEmail: admin.email,
      action: 'order.status_update',
      entityType: 'order',
      entityId: data.id,
      details: updatePayload,
    });
    revalidatePath('/admin/orders');
    revalidatePath('/admin/dashboard');
    return { success: true, data: { id: data.id, status: data.status } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to update order.',
    };
  }
}

export async function moderateReviewAction(
  input: z.infer<typeof moderateReviewSchema>,
): Promise<AdminActionResult<{ id: string; action: string }>> {
  const admin = await requireAdminUser();
  const parsed = moderateReviewSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid moderation request.' };
  }

  try {
    const supabase = getServiceSupabase();
    if (parsed.data.action === 'delete') {
      const { error } = await supabase
        .from('product_reviews')
        .delete()
        .eq('id', parsed.data.reviewId);
      if (error) return { success: false, error: error.message };
    } else {
      const nextStatus = parsed.data.action === 'approve' ? 'approved' : 'rejected';
      const isApproved = nextStatus === 'approved';
      const modernUpdate = await supabase
        .from('product_reviews')
        .update({ status: nextStatus, is_approved: isApproved })
        .eq('id', parsed.data.reviewId);

      if (modernUpdate.error) {
        const isMissingCol =
          modernUpdate.error.code === '42703' ||
          modernUpdate.error.code === 'PGRST204' ||
          (modernUpdate.error.message ?? '').includes('column');
        if (isMissingCol) {
          const legacyUpdate = await supabase
            .from('product_reviews')
            .update({ is_approved: isApproved })
            .eq('id', parsed.data.reviewId);
          if (legacyUpdate.error) return { success: false, error: legacyUpdate.error.message };
        } else {
          return { success: false, error: modernUpdate.error.message };
        }
      }
    }

    // Recalculate product rating summary strictly from real approved reviews
    // (also kept in sync by Postgres trigger after 011_reviews_system.sql is run).
    const { data: approvedRows } = await supabase
      .from('product_reviews')
      .select('rating')
      .eq('product_id', parsed.data.productId)
      .eq('is_approved', true);

    const count = approvedRows?.length ?? 0;
    const avg =
      count > 0
        ? Number(
            (
              approvedRows!.reduce((acc, row) => acc + Number(row.rating || 0), 0) / count
            ).toFixed(2),
          )
        : 0;

    const prodUpdate = await supabase
      .from('products')
      .update({ rating_avg: avg, rating_count: count, rating: avg, reviews_count: count })
      .eq('id', parsed.data.productId);

    if (
      prodUpdate.error &&
      (prodUpdate.error.code === '42703' ||
        prodUpdate.error.code === 'PGRST204' ||
        (prodUpdate.error.message ?? '').includes('column'))
    ) {
      await supabase
        .from('products')
        .update({ rating: avg, reviews_count: count })
        .eq('id', parsed.data.productId);
    }

    const parent = await getProductById(parsed.data.productId);
    await recordAdminAuditLog({
      actorUserId: admin.id,
      actorEmail: admin.email,
      action: `review.${parsed.data.action}`,
      entityType: 'product_review',
      entityId: parsed.data.reviewId,
      details: { productId: parsed.data.productId, approvedCount: count, averageRating: avg },
    });

    revalidateTag('reviews', 'max');
    revalidateTag(`product-reviews:${parsed.data.productId}`, 'max');
    revalidateCatalogCaches(parent?.slug);
    revalidatePath('/admin/reviews');
    return { success: true, data: { id: parsed.data.reviewId, action: parsed.data.action } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to moderate review.',
    };
  }
}

export async function saveProductAction(
  input: z.infer<typeof upsertProductActionSchema>,
): Promise<AdminActionResult<{ id: string; slug: string }>> {
  const admin = await requireAdminUser();
  const parsed = upsertProductActionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || 'Invalid product payload.' };
  }

  const d = parsed.data;
  try {
    if (d.id) {
      const updated = await updateProduct(d.id, {
        name: d.name,
        slug: generateSlug(d.name),
        brand: d.brand || 'MIVESSORA',
        category: d.category,
        description: d.description,
        short_desc: d.shortDesc,
        benefits: d.benefits,
        ingredients: d.ingredients,
        how_to_use: d.howToUse,
        skin_types: d.skinTypes,
        volume: d.volume,
        ph: d.ph,
        shelf_life: d.shelfLife,
        certifications: d.certifications,
        warnings: d.warnings,
        base_price: d.basePrice,
        compare_price: d.comparePrice ?? null,
        is_active: d.isActive,
      });

      await updateProductVariants(d.id, d.sku, d.basePrice, d.inventory, d.selectedSizes);
      await recordAdminAuditLog({
        actorUserId: admin.id,
        actorEmail: admin.email,
        action: 'product.update',
        entityType: 'product',
        entityId: d.id,
        details: { slug: updated.slug, is_active: d.isActive },
      });
      revalidateCatalogCaches(updated.slug);
      revalidatePath('/admin/products');
      return { success: true, data: { id: updated.id, slug: updated.slug } };
    }

    const created = await createProduct({
      name: d.name,
      slug: generateSlug(d.name),
      brand: d.brand || 'MIVESSORA',
      category: d.category,
      description: d.description,
      short_desc: d.shortDesc,
      benefits: d.benefits,
      ingredients: d.ingredients,
      how_to_use: d.howToUse,
      skin_types: d.skinTypes,
      volume: d.volume,
      ph: d.ph,
      shelf_life: d.shelfLife,
      certifications: d.certifications,
      warnings: d.warnings,
      base_price: d.basePrice,
      compare_price: d.comparePrice ?? undefined,
      is_active: d.isActive,
    });

    const sizes = d.selectedSizes.length > 0 ? d.selectedSizes : ['One Size'];
    const perVariant = Math.floor(d.inventory / sizes.length);
    await createProductVariants(
      sizes.map((size) => ({
        product_id: created.id,
        sku: `${d.sku}-${size.replace(/\./g, '')}`,
        size,
        price: d.basePrice,
        inventory_count: perVariant,
        is_available: true,
      })),
    );

    await recordAdminAuditLog({
      actorUserId: admin.id,
      actorEmail: admin.email,
      action: 'product.create',
      entityType: 'product',
      entityId: created.id,
      details: { slug: created.slug, is_active: d.isActive },
    });
    revalidateCatalogCaches(created.slug);
    revalidatePath('/admin/products');
    return { success: true, data: { id: created.id, slug: created.slug } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to save product.',
    };
  }
}

export async function deleteProductAction(productId: string): Promise<AdminActionResult> {
  const parsedId = uuidSchema.safeParse(productId);
  if (!parsedId.success) {
    return { success: false, error: 'Invalid product ID.' };
  }

  try {
    const admin = await requireAdminUser();
    const existing = await getProductById(parsedId.data);
    await deleteProduct(parsedId.data);
    await recordAdminAuditLog({
      actorUserId: admin.id,
      actorEmail: admin.email,
      action: 'product.delete',
      entityType: 'product',
      entityId: parsedId.data,
      details: { slug: existing?.slug ?? null },
    });
    revalidateCatalogCaches(existing?.slug);
    revalidatePath('/admin/products');
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to delete product.',
    };
  }
}
