import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { CheckCircle2, Mail, MessageCircle, Package } from 'lucide-react';
import PrintReceiptButton from '@/components/checkout/PrintReceiptButton';
import { Card } from '@/components/ui/Card';
import { buildStoreWhatsAppHref } from '@/lib/checkout/contract';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';
import { sanitizeOrderImageSnapshots } from '@/lib/supabase/product-images';
import { getServiceSupabase } from '@/lib/supabase/server';
import { formatDate, formatPrice } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const ORDER_TOKEN_PATTERN = /^[a-f0-9]{32,128}$/i;

export const metadata: Metadata = buildPageMetadata({
  title: 'Order Confirmation',
  description: 'View your private MIVESSORA order receipt and fulfillment status.',
  path: '/order-confirmation',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

interface OrderItemView {
  id: string;
  product_name: string;
  product_image: string | null;
  sku: string | null;
  size: string | null;
  color: string | null;
  price: number;
  quantity: number;
  subtotal: number;
}

interface StatusHistoryRow {
  id: string;
  from_status: string | null;
  to_status: string;
  reason: string | null;
  created_at: string;
}

export default async function TokenOrderConfirmationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const cleanToken = (token ?? '').trim();
  if (!ORDER_TOKEN_PATTERN.test(cleanToken)) {
    notFound();
  }

  const service = getServiceSupabase();

  const { data: orderRow, error } = await service
    .from('orders')
    .select(
      `
      id,
      order_number,
      order_token,
      status,
      payment_status,
      payment_method,
      subtotal,
      shipping,
      cod_fee,
      discount,
      total,
      shipping_address,
      coupon_code,
      created_at,
      order_items (
        id,
        product_name,
        product_image,
        sku,
        size,
        color,
        price,
        quantity,
        subtotal
      )
    `,
    )
    .eq('order_token', cleanToken)
    .maybeSingle();

  if (error || !orderRow) {
    notFound();
  }

  const sanitized = sanitizeOrderImageSnapshots(orderRow) as typeof orderRow & {
    order_items: OrderItemView[];
  };

  const { data: historyRows } = await service
    .from('order_status_history')
    .select('id, from_status, to_status, reason, created_at')
    .eq('order_id', sanitized.id)
    .order('created_at', { ascending: true });

  const history = (historyRows ?? []) as StatusHistoryRow[];
  const address = (sanitized.shipping_address ?? {}) as Record<string, string>;
  const whatsappHref = buildStoreWhatsAppHref(sanitized.order_number, sanitized.order_token);
  const codFee = Number(sanitized.cod_fee ?? 0);
  const discount = Number(sanitized.discount ?? 0);

  return (
    <div className="min-h-screen bg-ivory py-8 sm:py-12">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-6">
        <Card className="p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 pb-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-9 h-9 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  Order Confirmed
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900 mt-0.5">
                  {sanitized.order_number}
                </h1>
                <p className="text-sm text-neutral-600 mt-1">
                  Placed on {formatDate(sanitized.created_at)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-ice-blue px-3 py-1 text-xs font-semibold text-deep-ocean capitalize">
                Status: {sanitized.status}
              </span>
              <span className="inline-flex items-center rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-800 capitalize">
                Payment: {sanitized.payment_status} ({sanitized.payment_method || 'cod'})
              </span>
              <PrintReceiptButton />
            </div>
          </div>

          <div className="py-6 space-y-4 border-b border-neutral-200">
            <h2 className="text-lg font-bold text-neutral-900">Items Ordered</h2>
            <div className="space-y-3">
              {(sanitized.order_items ?? []).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-4 rounded-lg border border-neutral-200 bg-white p-3"
                >
                  <div className="relative w-14 h-14 bg-neutral-100 rounded-md overflow-hidden shrink-0">
                    <Image
                      src={item.product_image || '/placeholder.png'}
                      alt={item.product_name}
                      fill
                      className="object-cover"
                      sizes="56px"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-neutral-900 truncate">
                      {item.product_name}
                    </p>
                    <p className="text-xs text-neutral-600">
                      {[item.size ? `Size: ${item.size}` : null, item.sku ? `SKU: ${item.sku}` : null]
                        .filter(Boolean)
                        .join(' · ')}{' '}
                      · Qty: {item.quantity}
                    </p>
                  </div>
                  <p className="font-semibold text-sm text-neutral-900">
                    {formatPrice(Number(item.subtotal ?? item.price * item.quantity))}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-6 border-b border-neutral-200">
            <div>
              <h2 className="text-base font-bold text-neutral-900 mb-2">Delivery Details</h2>
              <div className="text-sm text-neutral-700 space-y-1">
                <p className="font-medium text-neutral-900">{address.name}</p>
                <p>{address.address_line1}</p>
                {address.address_line2 ? <p>{address.address_line2}</p> : null}
                <p>
                  {[address.city, address.postal_code, address.country || 'PK']
                    .filter(Boolean)
                    .join(', ')}
                </p>
                <p>{address.phone}</p>
                <p>{address.email}</p>
              </div>
            </div>

            <div>
              <h2 className="text-base font-bold text-neutral-900 mb-2">Payment Summary</h2>
              <div className="text-sm space-y-2">
                <div className="flex justify-between text-neutral-700">
                  <span>Subtotal</span>
                  <span>{formatPrice(Number(sanitized.subtotal))}</span>
                </div>
                {discount > 0 ? (
                  <div className="flex justify-between text-emerald-700">
                    <span>
                      Discount{sanitized.coupon_code ? ` (${sanitized.coupon_code})` : ''}
                    </span>
                    <span>-{formatPrice(discount)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-neutral-700">
                  <span>Shipping</span>
                  <span>
                    {Number(sanitized.shipping) === 0
                      ? 'Free'
                      : formatPrice(Number(sanitized.shipping))}
                  </span>
                </div>
                {codFee > 0 ? (
                  <div className="flex justify-between text-neutral-700">
                    <span>Cash on Delivery Fee</span>
                    <span>{formatPrice(codFee)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-base font-bold text-neutral-900 pt-2 border-t border-neutral-200">
                  <span>Total (PKR)</span>
                  <span>{formatPrice(Number(sanitized.total))}</span>
                </div>
              </div>
            </div>
          </div>

          {history.length > 0 ? (
            <div className="py-6 border-b border-neutral-200">
              <h2 className="text-base font-bold text-neutral-900 mb-3 flex items-center gap-2">
                <Package size={18} aria-hidden="true" />
                Order Timeline
              </h2>
              <ol className="space-y-2 text-sm">
                {history.map((entry) => (
                  <li key={entry.id} className="flex items-start justify-between gap-4">
                    <div>
                      <span className="font-medium capitalize text-neutral-900">
                        {entry.to_status}
                      </span>
                      {entry.reason ? (
                        <span className="text-neutral-600"> — {entry.reason}</span>
                      ) : null}
                    </div>
                    <span className="text-xs text-neutral-500 shrink-0">
                      {formatDate(entry.created_at)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          <div className="pt-6 space-y-4">
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-700 space-y-2">
              <p className="font-semibold text-neutral-900">Need help with this order?</p>
              <div className="flex flex-wrap gap-3">
                {whatsappHref ? (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors"
                  >
                    <MessageCircle size={16} aria-hidden="true" />
                    Contact us on WhatsApp
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                    <MessageCircle size={15} aria-hidden="true" />
                    WhatsApp Support: [OWNER TO CONFIGURE NEXT_PUBLIC_STORE_WHATSAPP]
                  </span>
                )}

                <a
                  href={`mailto:mivessora@gmail.com?subject=${encodeURIComponent(`Order Inquiry: ${sanitized.order_number}`)}`}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-100 transition-colors"
                >
                  <Mail size={16} aria-hidden="true" />
                  mivessora@gmail.com
                </a>
              </div>
              <p className="text-xs text-neutral-600">
                Save this private link to check your order status anytime without signing in.
              </p>
            </div>

            <div className="flex flex-wrap gap-3 justify-between">
              <Link
                href="/products"
                className="min-h-[44px] inline-flex items-center justify-center rounded-lg bg-deep-ocean px-5 py-2.5 text-sm font-semibold text-white hover:bg-royal-blue transition-colors"
              >
                Continue Shopping
              </Link>
              <Link
                href="/account"
                className="min-h-[44px] inline-flex items-center justify-center rounded-lg border border-neutral-300 bg-white px-5 py-2.5 text-sm font-medium text-neutral-800 hover:bg-neutral-50 transition-colors"
              >
                View Account Orders
              </Link>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
