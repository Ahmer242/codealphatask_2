export interface OrderEmailItem {
  productName: string;
  sku: string | null;
  size: string | null;
  color?: string | null;
  price: number;
  quantity: number;
  subtotal: number;
}

export interface OrderEmailData {
  orderId: string;
  orderNumber: string;
  orderToken?: string | null;
  orderStatusUrl?: string | null;
  whatsappHref?: string | null;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  shippingAddress: Record<string, string>;
  items: OrderEmailItem[];
  subtotal: number;
  shipping: number;
  codFee?: number;
  tax: number;
  discount: number;
  total: number;
  paymentMethod: string;
  status: string;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatAmount(amount: number): string {
  return `PKR ${Number(amount || 0).toFixed(2)}`;
}
