import { NextResponse } from 'next/server';
import { getVerifiedAdminUser, recordAdminAuditLog } from '@/lib/admin-auth';
import { createClient, getServiceSupabase } from '@/lib/supabase/server';
import { z } from 'zod';

const orderIdSchema = z.string().uuid('Invalid order ID.');
const cancelBodySchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const parsedId = orderIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ success: false, error: 'Invalid order ID' }, { status: 400 });
  }

  let reason: string | null = null;
  try {
    const raw = await request.text();
    if (raw.trim()) {
      const parsedBody = cancelBodySchema.safeParse(JSON.parse(raw));
      if (!parsedBody.success) {
        return NextResponse.json({ success: false, error: 'Invalid cancellation reason.' }, { status: 400 });
      }
      reason = parsedBody.data.reason ?? null;
    }
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }

  const adminUser = await getVerifiedAdminUser();
  const service = getServiceSupabase();

  const { data: order, error: orderError } = await service
    .from('orders')
    .select('id, user_id, status')
    .eq('id', parsedId.data)
    .maybeSingle();

  if (orderError || !order) {
    return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
  }

  const isOwner = order.user_id === user.id;
  if (!isOwner && !adminUser) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  if (!adminUser && order.status !== 'pending' && order.status !== 'confirmed') {
    return NextResponse.json(
      {
        success: false,
        error: 'Only pending or newly confirmed orders can be self-cancelled.',
      },
      { status: 409 },
    );
  }

  const { data: cancelResult, error: rpcError } = await service.rpc('cancel_order', {
    p_order_id: parsedId.data,
    p_actor_id: user.id,
    p_reason: reason ?? (adminUser ? 'Cancelled by admin' : 'Cancelled by customer'),
  });

  if (rpcError) {
    const msg = rpcError.message ?? '';
    if (msg.includes('ORDER_CANNOT_BE_CANCELLED')) {
      return NextResponse.json(
        { success: false, error: 'Delivered or refunded orders cannot be cancelled.' },
        { status: 409 },
      );
    }
    return NextResponse.json({ success: false, error: 'Failed to cancel order.' }, { status: 500 });
  }

  if (adminUser) {
    await recordAdminAuditLog({
      actorUserId: adminUser.id,
      actorEmail: adminUser.email,
      action: 'order.cancel',
      entityType: 'order',
      entityId: parsedId.data,
      details: { reason },
    });
  }

  return NextResponse.json({ success: true, data: cancelResult });
}
