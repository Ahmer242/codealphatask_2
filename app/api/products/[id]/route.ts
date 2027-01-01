import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getVerifiedAdminUser, recordAdminAuditLog } from '@/lib/admin-auth';
import {
  deleteProduct,
  getProductById,
  getProductBySlug,
  updateProduct,
  updateProductVariants,
} from '@/lib/supabase/db';
import { generateSlug } from '@/lib/utils';

const productIdentifierSchema = z.string().trim().min(1).max(255);
const productIdSchema = z.string().uuid();
const contentListSchema = z.array(z.string().trim().min(1).max(240)).max(30);

const updateProductSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  brand: z.string().trim().max(120).optional(),
  category: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().min(1).max(10_000).optional(),
  shortDesc: z.string().trim().max(500).optional(),
  benefits: contentListSchema.optional(),
  ingredients: z.string().trim().max(4_000).optional(),
  howToUse: z.string().trim().max(2_000).optional(),
  skinTypes: contentListSchema.optional(),
  volume: z.string().trim().max(200).optional(),
  ph: z.string().trim().max(200).optional(),
  shelfLife: z.string().trim().max(300).optional(),
  certifications: contentListSchema.optional(),
  warnings: z.string().trim().max(2_000).optional(),
  basePrice: z.number().finite().min(0).optional(),
  comparePrice: z.number().finite().min(0).nullable().optional(),
  sku: z.string().trim().min(1).max(100).optional(),
  inventory: z.number().int().min(0).optional(),
  selectedSizes: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  isActive: z.boolean().optional(),
}).strict();

type RouteContext = { params: Promise<{ id: string }> };

async function requireAdmin() {
  return getVerifiedAdminUser();
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  const parsedId = productIdentifierSchema.safeParse((await params).id);
  if (!parsedId.success) {
    return NextResponse.json({ success: false, error: 'Invalid product ID.' }, { status: 400 });
  }

  try {
    const isProductId = productIdSchema.safeParse(parsedId.data).success;
    const adminRequest = request.nextUrl.searchParams.get('admin') === 'true';
    const adminUser = adminRequest ? await requireAdmin() : null;

    if (adminRequest && !adminUser) {
      return NextResponse.json({ success: false, error: 'Unauthorized admin access' }, { status: 401 });
    }

    let product = adminUser && isProductId
      ? await getProductById(parsedId.data)
      : await getProductBySlug(parsedId.data);

    if (!product && isProductId && !adminUser && (await requireAdmin())) {
      product = await getProductById(parsedId.data);
    }

    if (!product) {
      return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: product });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch product.';
    console.error('[GET /api/products/[id]]', message);
    return NextResponse.json({ success: false, error: 'Failed to fetch product.' }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return NextResponse.json({ success: false, error: 'Unauthorized admin access' }, { status: 401 });
  }

  const parsedId = productIdSchema.safeParse((await params).id);
  if (!parsedId.success) {
    return NextResponse.json({ success: false, error: 'Invalid product ID.' }, { status: 400 });
  }

  try {
    await deleteProduct(parsedId.data);
    await recordAdminAuditLog({
      actorUserId: adminUser.id,
      actorEmail: adminUser.email,
      action: 'product.delete',
      entityType: 'product',
      entityId: parsedId.data,
    });
    revalidateTag('products', 'max');
    return NextResponse.json({ success: true, message: 'Product deleted successfully' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to delete product.';
    console.error('[DELETE /api/products/[id]]', message);
    return NextResponse.json({ success: false, error: 'Failed to delete product.' }, { status: 500 });
  }
}

async function handleUpdate(request: NextRequest, { params }: RouteContext) {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return NextResponse.json({ success: false, error: 'Unauthorized admin access' }, { status: 401 });
  }

  const parsedId = productIdSchema.safeParse((await params).id);
  if (!parsedId.success) {
    return NextResponse.json({ success: false, error: 'Invalid product ID.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsedBody = updateProductSchema.safeParse(body);
  if (!parsedBody.success || Object.keys(parsedBody.data ?? {}).length === 0) {
    return NextResponse.json({ success: false, error: 'Invalid product details.' }, { status: 400 });
  }

  try {
    const input = parsedBody.data;
    const updates: Parameters<typeof updateProduct>[1] = {};
    if (input.name !== undefined) {
      updates.name = input.name;
      updates.slug = generateSlug(input.name);
    }
    if (input.brand !== undefined) updates.brand = input.brand || 'MIVESSORA';
    if (input.category !== undefined) updates.category = input.category;
    if (input.description !== undefined) updates.description = input.description;
    if (input.shortDesc !== undefined) updates.short_desc = input.shortDesc;
    if (input.benefits !== undefined) updates.benefits = input.benefits;
    if (input.ingredients !== undefined) updates.ingredients = input.ingredients;
    if (input.howToUse !== undefined) updates.how_to_use = input.howToUse;
    if (input.skinTypes !== undefined) updates.skin_types = input.skinTypes;
    if (input.volume !== undefined) updates.volume = input.volume;
    if (input.ph !== undefined) updates.ph = input.ph;
    if (input.shelfLife !== undefined) updates.shelf_life = input.shelfLife;
    if (input.certifications !== undefined) updates.certifications = input.certifications;
    if (input.warnings !== undefined) updates.warnings = input.warnings;
    if (input.basePrice !== undefined) updates.base_price = input.basePrice;
    if (input.comparePrice !== undefined) updates.compare_price = input.comparePrice;
    if (input.isActive !== undefined) updates.is_active = input.isActive;

    const existingForValidation = await getProductById(parsedId.data);
    const effectiveBasePrice = input.basePrice ?? Number(existingForValidation?.base_price ?? 0);
    const effectiveComparePrice =
      input.comparePrice !== undefined
        ? input.comparePrice
        : (existingForValidation?.compare_price ?? null);

    if (
      effectiveComparePrice !== null &&
      Number.isFinite(Number(effectiveComparePrice)) &&
      Number(effectiveComparePrice) < effectiveBasePrice
    ) {
      return NextResponse.json(
        { success: false, error: 'Compare-at price must be greater than or equal to base price.' },
        { status: 400 },
      );
    }

    const updatedProduct = Object.keys(updates).length > 0
      ? await updateProduct(parsedId.data, updates)
      : existingForValidation;

    if (input.sku !== undefined || input.inventory !== undefined || input.selectedSizes !== undefined) {
      await updateProductVariants(
        parsedId.data,
        input.sku ?? 'SKU',
        input.basePrice ?? Number(updatedProduct?.base_price ?? 0),
        input.inventory ?? 0,
        input.selectedSizes ?? [],
      );
    }

    const fullProduct = await getProductById(parsedId.data);
    await recordAdminAuditLog({
      actorUserId: adminUser.id,
      actorEmail: adminUser.email,
      action: 'product.update',
      entityType: 'product',
      entityId: parsedId.data,
      details: { updatedFields: Object.keys(input) },
    });
    revalidateTag('products', 'max');
    return NextResponse.json({
      success: true,
      data: fullProduct,
      message: 'Product updated successfully',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update product.';
    console.error('[PUT/PATCH /api/products/[id]]', message);
    return NextResponse.json({ success: false, error: 'Failed to update product.' }, { status: 500 });
  }
}

export const PATCH = handleUpdate;
export const PUT = handleUpdate;
