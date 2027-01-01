import { escapeHtml, formatAmount, OrderEmailData } from '../order-types';

export function customerOrderConfirmationTemplate(order: OrderEmailData): string {
  const address = order.shippingAddress;
  const items = order.items
    .map(
      (item) => `
        <tr>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb">${escapeHtml(item.productName)}<br><small>${escapeHtml([item.sku, item.size].filter(Boolean).join(' | '))}</small></td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:center">${item.quantity}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right">${formatAmount(item.price)}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right">${formatAmount(item.subtotal)}</td>
        </tr>`
    )
    .join('');

  return `
    <div style="font-family:Arial,sans-serif;max-width:680px;margin:0 auto;color:#171717">
      <h1 style="margin-bottom:4px">Thank you for your order, ${escapeHtml(order.customerName)}!</h1>
      <p style="color:#525252">We have received your order and will notify you when it ships.</p>
      <p><strong>Order:</strong> ${escapeHtml(order.orderNumber)}<br><strong>Placed:</strong> ${escapeHtml(order.createdAt)}<br><strong>Order ID:</strong> ${escapeHtml(order.orderId)}</p>
      <h2 style="font-size:18px;margin-top:28px">Your items</h2>
      <table style="width:100%;border-collapse:collapse">
        <thead><tr style="background:#f5f5f5"><th style="padding:10px;text-align:left">Product</th><th style="padding:10px">Qty</th><th style="padding:10px;text-align:right">Unit price</th><th style="padding:10px;text-align:right">Amount</th></tr></thead>
        <tbody>${items}</tbody>
      </table>
      <div style="margin:20px 0 0 auto;max-width:280px">
        <p>Subtotal: <strong style="float:right">${formatAmount(order.subtotal)}</strong></p>
        <p>Shipping: <strong style="float:right">${formatAmount(order.shipping)}</strong></p>
        ${(order.codFee ?? 0) > 0 ? `<p>Cash on Delivery Fee: <strong style="float:right">${formatAmount(order.codFee ?? 0)}</strong></p>` : ''}
        ${order.discount > 0 ? `<p>Discount: <strong style="float:right">-${formatAmount(order.discount)}</strong></p>` : ''}
        <p style="border-top:1px solid #d4d4d4;padding-top:10px;font-size:18px">Total: <strong style="float:right">${formatAmount(order.total)}</strong></p>
      </div>
      <h2 style="font-size:18px;margin-top:28px">Shipping details</h2>
      <p>${escapeHtml(address.name)}<br>${escapeHtml(address.address_line1)}<br>${escapeHtml([address.city, address.state, address.postal_code].filter(Boolean).join(', '))}<br>${escapeHtml(address.country)}<br>${escapeHtml(address.phone)}<br>${escapeHtml(address.email)}</p>
      ${order.orderStatusUrl ? `<p style="margin-top:20px"><a href="${escapeHtml(order.orderStatusUrl)}" style="display:inline-block;padding:10px 18px;background:#0a2540;color:#ffffff;text-decoration:none;border-radius:6px">View Order Status &amp; Receipt</a></p>` : ''}
      ${order.whatsappHref ? `<p style="margin-top:12px">Need help? <a href="${escapeHtml(order.whatsappHref)}">Message us on WhatsApp</a></p>` : ''}
      <p style="color:#525252;margin-top:28px">Payment method: ${escapeHtml(order.paymentMethod)}. Your order status is currently ${escapeHtml(order.status)}.</p>
    </div>`;
}
