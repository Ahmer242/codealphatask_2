import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getVerifiedAdminUser, recordAdminAuditLog } from '@/lib/admin-auth';
import {
  PRODUCT_IMAGE_MAX_BYTES,
  productImageAltSchema,
  productImageIdSchema,
} from '@/lib/product-image-contract';
import {
  ProductImageUploadError,
  uploadProductImage,
} from '@/lib/product-image-upload';

export const runtime = 'nodejs';

const imageFileSchema = z.instanceof(File)
  .refine((file) => file.size > 0 && file.size <= PRODUCT_IMAGE_MAX_BYTES)
  .refine((file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type));

const uploadFormSchema = z.object({
  file: imageFileSchema,
  alt: productImageAltSchema,
}).strict();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const adminUser = await getVerifiedAdminUser();
  if (!adminUser) {
    return NextResponse.json({ success: false, error: 'Unauthorized admin access' }, { status: 401 });
  }

  const parsedProductId = productImageIdSchema.safeParse((await params).id);
  if (!parsedProductId.success) {
    return NextResponse.json({ success: false, error: 'Invalid product ID.' }, { status: 400 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid multipart image upload.' }, { status: 400 });
  }

  const alt = formData.get('alt');
  const parsedForm = uploadFormSchema.safeParse({
    file: formData.get('file'),
    alt: typeof alt === 'string' ? alt : undefined,
  });
  if (!parsedForm.success) {
    return NextResponse.json(
      { success: false, error: 'Upload a JPEG, PNG, or WebP file no larger than 5 MB.' },
      { status: 400 },
    );
  }

  try {
    const image = await uploadProductImage(
      parsedProductId.data,
      parsedForm.data.file,
      parsedForm.data.alt,
    );
    await recordAdminAuditLog({
      actorUserId: adminUser.id,
      actorEmail: adminUser.email,
      action: 'product_image.upload',
      entityType: 'product',
      entityId: parsedProductId.data,
      details: { imageId: image.id, url: image.url },
    });
    revalidateTag('products', 'max');
    return NextResponse.json({ success: true, data: image }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Image upload failed.';
    if (!(error instanceof ProductImageUploadError)) {
      console.error('[POST /api/products/[id]/images/process]', message);
    }
    return NextResponse.json(
      { success: false, error: message },
      { status: error instanceof ProductImageUploadError ? 400 : 500 },
    );
  }
}