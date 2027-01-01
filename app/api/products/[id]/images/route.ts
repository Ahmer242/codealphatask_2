import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedAdminUser, recordAdminAuditLog } from '@/lib/admin-auth';
import { productImageDeleteSchema, productImageIdSchema } from '@/lib/product-image-contract';
import { deleteProductImageRows } from '@/lib/supabase/product-images';

export async function DELETE(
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request payload.' }, { status: 400 });
  }

  const parsedBody = productImageDeleteSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ success: false, error: 'Select valid product image IDs.' }, { status: 400 });
  }

  try {
    await deleteProductImageRows(parsedProductId.data, parsedBody.data.imageIds);
    await recordAdminAuditLog({
      actorUserId: adminUser.id,
      actorEmail: adminUser.email,
      action: 'product_image.delete',
      entityType: 'product',
      entityId: parsedProductId.data,
      details: { imageIds: parsedBody.data.imageIds },
    });
    revalidateTag('products', 'max');
    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to delete product images.';
    console.error('[DELETE /api/products/[id]/images]', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}