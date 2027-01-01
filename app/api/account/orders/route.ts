import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { sanitizeOrderImageSnapshots } from '@/lib/supabase/product-images';

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { data: orders, error: ordersError } = await supabase
      .from('orders')
      .select(`
        *,
        order_items (
          id,
          order_id,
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
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (ordersError) {
      return NextResponse.json({ success: false, error: ordersError.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: sanitizeOrderImageSnapshots(orders || []),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
