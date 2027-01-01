import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getVerifiedAdminUser, recordAdminAuditLog } from '@/lib/admin-auth';
import {
  createProduct,
  createProductVariants,
  getAdminProducts,
  getProductBySlug,
  getPublicProducts,
} from '@/lib/supabase/db';
import { generateSlug } from '@/lib/utils';

const productListQuerySchema = z.object({
  slug: z.string().trim().min(1).max(255).optional(),
  admin: z.enum(['true', 'false']).optional(),
}).strict();

const contentListSchema = z.array(z.string().trim().min(1).max(240)).max(30);

const createProductSchema = z.object({
  name: z.string().trim().min(1).max(200),
  brand: z.string().trim().max(120).optional(),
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
  .strict()
  .refine(
    (data) => data.comparePrice === undefined || data.comparePrice === null || data.comparePrice >= data.basePrice,
    { message: 'Compare-at price must be greater than or equal to base price.', path: ['comparePrice'] },
  );

export async function GET(request: NextRequest) {
  const parsedQuery = productListQuerySchema.safeParse({
    slug: request.nextUrl.searchParams.get('slug') ?? undefined,
    admin: request.nextUrl.searchParams.get('admin') ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json({ success: false, error: 'Invalid product query.' }, { status: 400 });
  }

  const { slug, admin } = parsedQuery.data;
  const isAdminQuery = admin === 'true';
  if (isAdminQuery && !(await getVerifiedAdminUser())) {
    return NextResponse.json({ success: false, error: 'Unauthorized admin access' }, { status: 401 });
  }

  try {
    if (slug) {
      const product = await getProductBySlug(slug);
      if (!product) {
        return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: product });
    }

    const products = isAdminQuery ? await getAdminProducts() : await getPublicProducts();
    const response = NextResponse.json({ success: true, data: products });
    if (!isAdminQuery) {
      response.headers.set('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    }
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch products.';
    console.error('[GET /api/products]', message);
    return NextResponse.json({ success: false, error: 'Failed to fetch products.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const adminUser = await getVerifiedAdminUser();
  if (!adminUser) {
    return NextResponse.json({ success: false, error: 'Unauthorized admin access' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsedBody = createProductSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ success: false, error: 'Invalid product details.' }, { status: 400 });
  }

  try {
    const input = parsedBody.data;
    const product = await createProduct({
      name: input.name,
      slug: generateSlug(input.name),
      brand: input.brand?.trim() || 'MIVESSORA',
      category: input.category,
      description: input.description,
      short_desc: input.shortDesc,
      benefits: input.benefits,
      ingredients: input.ingredients,
      how_to_use: input.howToUse,
      skin_types: input.skinTypes,
      volume: input.volume,
      ph: input.ph,
      shelf_life: input.shelfLife,
      certifications: input.certifications,
      warnings: input.warnings,
      base_price: input.basePrice,
      compare_price: input.comparePrice ?? undefined,
      is_active: input.isActive,
    });

    const sizes = input.selectedSizes;
    const variantCount = sizes.length || 1;
    const inventoryPerVariant = Math.floor(input.inventory / variantCount);
    const variants = sizes.length > 0
      ? sizes.map((size) => ({
          product_id: product.id,
          sku: `${input.sku}-${size.replace(/\./g, '')}`,
          size,
          price: input.basePrice,
          inventory_count: inventoryPerVariant,
          is_available: true,
        }))
      : [{
          product_id: product.id,
          sku: input.sku,
          size: 'One Size',
          price: input.basePrice,
          inventory_count: input.inventory,
          is_available: true,
        }];

    const createdVariants = await createProductVariants(variants);
    await recordAdminAuditLog({
      actorUserId: adminUser.id,
      actorEmail: adminUser.email,
      action: 'product.create',
      entityType: 'product',
      entityId: product.id,
      details: { slug: product.slug, sku: input.sku, isActive: input.isActive, variants: createdVariants.length },
    });
    revalidateTag('products', 'max');

    return NextResponse.json({
      success: true,
      data: { product, variantsCreated: createdVariants.length },
      message: `Product created successfully with ${createdVariants.length} variants`,
    }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create product.';
    console.error('[POST /api/products]', message);
    return NextResponse.json({ success: false, error: 'Failed to create product.' }, { status: 500 });
  }
}
