import { escapeHtml, formatAmount, OrderEmailData } from '../order-types';

export function ownerNewOrderNotificationTemplate(order: OrderEmailData): string {
  const address = order.shippingAddress;
  const items = order.items
    .map(
      (item) => `
        <tr>
          <td style="padding:8px;border:1px solid #d4d4d4">${escapeHtml(item.productName)}</td>
          <td style="padding:8px;border:1px solid #d4d4d4">${escapeHtml(item.sku)}</td>
          <td style="padding:8px;border:1px solid #d4d4d4;text-align:center">${item.quantity}</td>
          <td style="padding:8px;border:1px solid #d4d4d4;text-align:right">${formatAmount(item.price)}</td>
          <td style="padding:8px;border:1px solid #d4d4d4;text-align:right">${formatAmount(item.subtotal)}</td>
        </tr>`
    )
    .join('');

  return `
    <div style="font-family:Arial,sans-serif;max-width:760px;margin:0 auto;color:#171717">
      <h1 style="color:#991b1b">New Order Received</h1>
      <p><strong>Order number:</strong> ${escapeHtml(order.orderNumber)}<br><strong>Order ID:</strong> ${escapeHtml(order.orderId)}<br><strong>Created:</strong> ${escapeHtml(order.createdAt)}<br><strong>Status:</strong> ${escapeHtml(order.status)}<br><strong>Payment method:</strong> ${escapeHtml(order.paymentMethod)}</p>
      <h2 style="font-size:18px">Customer and fulfillment details</h2>
      <p><strong>Name:</strong> ${escapeHtml(order.customerName)}<br><strong>Email:</strong> ${escapeHtml(order.customerEmail)}<br><strong>Phone:</strong> ${escapeHtml(address.phone)}<br><strong>Address:</strong> ${escapeHtml(address.address_line1)}${address.address_line2 ? `, ${escapeHtml(address.address_line2)}` : ''}<br><strong>City/Region:</strong> ${escapeHtml([address.city, address.state, address.postal_code].filter(Boolean).join(', '))}<br><strong>Country:</strong> ${escapeHtml(address.country)}</p>
      <h2 style="font-size:18px">Items to fulfill</h2>
      <table style="width:100%;border-collapse:collapse">
        <thead><tr style="background:#f5f5f5"><th style="padding:8px;border:1px solid #d4d4d4;text-align:left">Product</th><th style="padding:8px;border:1px solid #d4d4d4;text-align:left">SKU</th><th style="padding:8px;border:1px solid #d4d4d4">Qty</th><th style="padding:8px;border:1px solid #d4d4d4;text-align:right">Unit price</th><th style="padding:8px;border:1px solid #d4d4d4;text-align:right">Subtotal</th></tr></thead>
        <tbody>${items}</tbody>
      </table>
      <h2 style="font-size:18px;margin-top:24px">Financial summary</h2>
      <p>Subtotal: ${formatAmount(order.subtotal)}<br>Shipping: ${formatAmount(order.shipping)}<br>${(order.codFee ?? 0) > 0 ? `COD Fee: ${formatAmount(order.codFee ?? 0)}<br>` : ''}Discount: ${formatAmount(order.discount)}<br><strong>Total: ${formatAmount(order.total)}</strong></p>
      ${order.orderStatusUrl ? `<p>Receipt link: <a href="${escapeHtml(order.orderStatusUrl)}">${escapeHtml(order.orderStatusUrl)}</a></p>` : ''}
    </div>`;
}
