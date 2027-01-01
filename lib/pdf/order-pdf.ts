import 'server-only';

import PDFDocument from 'pdfkit';
import type { OrderEmailData } from '@/lib/email/order-types';

function amount(value: number): string {
  return `PKR ${Number(value || 0).toFixed(2)}`;
}

function text(value: unknown): string {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

/**
 * Generates the customer order confirmation PDF from one order only.
 * Internal notes, coupons, and payment gateway identifiers are excluded.
 */
export function generateOrderPdf(order: OrderEmailData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];

    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);

    const address = order.shippingAddress;
    document.fontSize(22).font('Helvetica-Bold').text('MIVESSORA Order Confirmation');
    document.moveDown(0.4);
    document.fontSize(10).font('Helvetica')
      .text(`Order: ${text(order.orderNumber)}`)
      .text(`Placed: ${text(order.createdAt)}`)
      .text(`Status: ${text(order.status)}`);

    document.moveDown(1);
    document.fontSize(13).font('Helvetica-Bold').text('Shipping details');
    document.fontSize(10).font('Helvetica')
      .text(text(address.name))
      .text(text(address.address_line1))
      .text([address.city, address.state, address.postal_code].filter(Boolean).map(text).join(', '))
      .text(text(address.country))
      .text(text(address.phone))
      .text(text(order.customerEmail));

    document.moveDown(1);
    document.fontSize(13).font('Helvetica-Bold').text('Items');
    document.moveDown(0.3);

    order.items.forEach((item) => {
      document.fontSize(10).font('Helvetica-Bold').text(text(item.productName));
      document.font('Helvetica')
        .text(`SKU: ${text(item.sku) || '-'} | Size: ${text(item.size) || '-'} | Qty: ${item.quantity}`)
        .text(`Unit price: ${amount(item.price)}    Subtotal: ${amount(item.subtotal)}`);
      document.moveDown(0.45);
    });

    document.moveDown(0.5);
    document.fontSize(11).font('Helvetica')
      .text(`Subtotal: ${amount(order.subtotal)}`, { align: 'right' })
      .text(`Shipping: ${amount(order.shipping)}`, { align: 'right' });
    if ((order.codFee ?? 0) > 0) {
      document.text(`COD Fee: ${amount(order.codFee ?? 0)}`, { align: 'right' });
    }
    if (order.discount > 0) {
      document.text(`Discount: -${amount(order.discount)}`, { align: 'right' });
    }
    document.font('Helvetica-Bold').text(`Total: ${amount(order.total)}`, { align: 'right' });

    document.end();
  });
}
