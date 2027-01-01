import { NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase/server';
import { verifyWebhookSignature } from '@/lib/safepay/webhook';
import { z } from 'zod';

const safepayWebhookSchema = z.object({
  data: z.object({ tracker: z.string().trim().min(1).max(255).optional() }).passthrough().optional(),
  tracker: z.string().trim().min(1).max(255).optional(),
}).passthrough();

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-sfpy-signature');

    if (!signature || !verifyWebhookSignature(rawBody, signature)) {
      console.error('Safepay Webhook: Invalid signature');
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    const parsedPayload = safepayWebhookSchema.safeParse(payload);
    if (!parsedPayload.success) {
      return NextResponse.json({ error: 'Missing tracker ID' }, { status: 400 });
    }

    // Safepay webhook payload structure
    const trackerId = parsedPayload.data.data?.tracker || parsedPayload.data.tracker;
    
    if (!trackerId) {
      console.error('Safepay Webhook: Missing tracker ID in payload');
      return NextResponse.json({ error: 'Missing tracker ID' }, { status: 400 });
    }

    const supabase = getServiceSupabase();
    
    // Update the order's payment status based on the tracker ID
    const { error } = await supabase
      .from('orders')
      .update({ 
        payment_status: 'completed',
        status: 'confirmed' 
      })
      .eq('safepay_tracker_id', trackerId);

    if (error) {
      console.error('Safepay Webhook: Failed to update order', error);
      return NextResponse.json({ error: 'Database update failed' }, { status: 500 });
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('Safepay Webhook Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
