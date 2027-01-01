import { NextResponse } from 'next/server';
import { getVerifiedAdminUser, recordAdminAuditLog } from '@/lib/admin-auth';
import { getServiceSupabase } from '@/lib/supabase/server';
import { sanitizeOrderImageSnapshots } from '@/lib/supabase/product-images';
import { z } from 'zod';

// Must mirror the CHECK constraint on public.orders.status exactly
const VALID_ORDER_STATUSES = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refunded',
] as const;

const orderIdSchema = z.string().uuid();
const updateOrderSchema = z.object({
  status: z.enum(VALID_ORDER_STATUSES).optional(),
  payment_status: z.string().trim().min(1).max(80).optional(),
  notes: z.string().max(500).nullable().optional(),
}).strict();

async function requireAdmin() {
  return getVerifiedAdminUser();
}

const ORDER_SELECT = `
  *,
  order_items (
    id,
    product_id,
    variant_id,
    product_name,
    product_image,
    sku,
    size,
    color,
    price,
    quantity,
    subtotal
  )
`;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const parsedId = orderIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ success: false, error: 'Invalid order ID' }, { status: 400 });
  }
  const supabase = getServiceSupabase();

  const { data, error } = await supabase
    .from('orders')
    .select(ORDER_SELECT)
    .eq('id', parsedId.data)
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 404 });
  }

  return NextResponse.json({ success: true, data: sanitizeOrderImageSnapshots(data) });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const parsedId = orderIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ success: false, error: 'Invalid order ID' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsedBody = updateOrderSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ success: false, error: 'Invalid order update' }, { status: 400 });
  }
  const updatePayload = parsedBody.data;

  if (Object.keys(updatePayload).length === 0) {
    return NextResponse.json({ success: false, error: 'No valid fields to update' }, { status: 400 });
  }

  const supabase = getServiceSupabase();

  if (updatePayload.status === 'cancelled') {
    const { error: cancelError } = await supabase.rpc('cancel_order', {
      p_order_id: parsedId.data,
      p_actor_id: adminUser.id,
      p_reason: updatePayload.notes ?? 'Cancelled by admin',
    });

    if (cancelError) {
      const missingCancelRpc =
        cancelError.code === '42883' ||
        cancelError.code === 'PGRST202' ||
        (cancelError.message ?? '').includes('Could not find the function') ||
        (cancelError.message ?? '').includes('does not exist');

      if (!missingCancelRpc) {
        const msg = cancelError.message ?? '';
        if (msg.includes('ORDER_NOT_FOUND')) {
          return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
        }
        if (msg.includes('ORDER_CANNOT_BE_CANCELLED')) {
          return NextResponse.json(
            { success: false, error: 'Delivered or refunded orders cannot be cancelled.' },
            { status: 409 },
          );
        }
        return NextResponse.json({ success: false, error: cancelError.message }, { status: 500 });
      }
    } else {
      const remainingUpdate: Record<string, unknown> = {};
      if (updatePayload.payment_status !== undefined) {
        remainingUpdate.payment_status = updatePayload.payment_status;
      }
      if (updatePayload.notes !== undefined) {
        remainingUpdate.notes = updatePayload.notes;
      }
      if (Object.keys(remainingUpdate).length > 0) {
        await supabase.from('orders').update(remainingUpdate).eq('id', parsedId.data);
      }

      const { data: cancelledOrder, error: fetchCancelledError } = await supabase
        .from('orders')
        .select(ORDER_SELECT)
        .eq('id', parsedId.data)
        .single();

      if (fetchCancelledError || !cancelledOrder) {
        return NextResponse.json(
          { success: false, error: fetchCancelledError?.message || 'Order not found' },
          { status: 500 },
        );
      }

      await recordAdminAuditLog({
        actorUserId: adminUser.id,
        actorEmail: adminUser.email,
        action: 'order.cancel',
        entityType: 'order',
        entityId: parsedId.data,
        details: updatePayload,
      });

      return NextResponse.json({
        success: true,
        data: sanitizeOrderImageSnapshots(cancelledOrder),
      });
    }
  }

  const { data, error } = await supabase
    .from('orders')
    .update(updatePayload)
    .eq('id', parsedId.data)
    .select(ORDER_SELECT)
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  await recordAdminAuditLog({
    actorUserId: adminUser.id,
    actorEmail: adminUser.email,
    action: 'order.update',
    entityType: 'order',
    entityId: parsedId.data,
    details: updatePayload,
  });

  return NextResponse.json({ success: true, data: sanitizeOrderImageSnapshots(data) });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const parsedId = orderIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ success: false, error: 'Invalid order ID' }, { status: 400 });
  }
  const supabase = getServiceSupabase();
  const { error } = await supabase.from('orders').delete().eq('id', parsedId.data);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  await recordAdminAuditLog({
    actorUserId: adminUser.id,
    actorEmail: adminUser.email,
    action: 'order.delete',
    entityType: 'order',
    entityId: parsedId.data,
  });

  return NextResponse.json({ success: true });
}