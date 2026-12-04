'use strict';

/**
 * services/invoice.service.js — Order Invoice Generation (JSON / HTML / PDF)
 * =============================================================================
 * Generates structured invoice data, printable HTML, and a self-contained
 * PDF-1.4 document with zero external native dependencies.
 */

const formatMoney = (n) => `$${Number(n || 0).toFixed(2)}`;

function escapePdfText(str) {
  return String(str || '')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Build a normalized invoice object from an Order document.
 */
function generateInvoiceData(order) {
  const addr = order.shippingAddress || {};
  return {
    invoiceNumber: `INV-${order.orderNumber}`,
    orderNumber:   order.orderNumber,
    issuedAt:      order.createdAt || new Date(),
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    orderStatus:   order.orderStatus,
    shippingMethod: order.shippingMethod || 'standard',
    customer: {
      name:  order.user?.name || 'Customer',
      email: order.user?.email || '',
    },
    shippingAddress: {
      street:  addr.street || '',
      city:    addr.city || '',
      state:   addr.state || '',
      zip:     addr.zip || '',
      country: addr.country || '',
      phone:   addr.phone || '',
    },
    items: (order.items || []).map((item) => ({
      name:      item.name,
      sku:       item.sku || null,
      quantity:  item.quantity,
      unitPrice: item.price,
      subtotal:  item.subtotal,
    })),
    totals: {
      itemsPrice:     order.itemsPrice,
      shippingPrice:  order.shippingPrice,
      taxPrice:       order.taxPrice,
      discountAmount: order.discountAmount || 0,
      totalPrice:     order.totalPrice,
    },
  };
}

/**
 * Render an HTML invoice suitable for browser printing or email attachments.
 */
function generateInvoiceHtml(order) {
  const inv = generateInvoiceData(order);

  const rows = inv.items
    .map(
      (i) => `
      <tr>
        <td>${escapeHtml(i.name)}</td>
        <td style="text-align:center;">${i.quantity}</td>
        <td style="text-align:right;">${formatMoney(i.unitPrice)}</td>
        <td style="text-align:right;">${formatMoney(i.subtotal)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Invoice ${escapeHtml(inv.invoiceNumber)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111827; margin: 40px; }
    .header { display: flex; justify-content: space-between; margin-bottom: 24px; }
    table { width: 100%; border-collapse: collapse; margin: 20px 0; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 10px 8px; text-align: left; }
    th { background: #f9fafb; }
    .totals { max-width: 320px; margin-left: auto; }
    .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
    .total-row { font-weight: bold; font-size: 1.1em; border-top: 2px solid #111827; padding-top: 8px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>INVOICE</h1>
      <p><strong>${escapeHtml(inv.invoiceNumber)}</strong><br/>Order: ${escapeHtml(inv.orderNumber)}</p>
    </div>
    <div style="text-align:right;">
      <p>Issued: ${new Date(inv.issuedAt).toISOString().slice(0, 10)}<br/>
      Payment: ${escapeHtml(inv.paymentMethod)} (${escapeHtml(inv.paymentStatus)})</p>
    </div>
  </div>
  <p><strong>Bill / Ship To:</strong><br/>
    ${escapeHtml(inv.customer.name)} (${escapeHtml(inv.customer.email)})<br/>
    ${escapeHtml(inv.shippingAddress.street)}, ${escapeHtml(inv.shippingAddress.city)},
    ${escapeHtml(inv.shippingAddress.state)} ${escapeHtml(inv.shippingAddress.zip)},
    ${escapeHtml(inv.shippingAddress.country)}
  </p>
  <table>
    <thead>
      <tr><th>Item</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Price</th><th style="text-align:right;">Subtotal</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div><span>Items:</span><span>${formatMoney(inv.totals.itemsPrice)}</span></div>
    <div><span>Shipping (${escapeHtml(inv.shippingMethod)}):</span><span>${formatMoney(inv.totals.shippingPrice)}</span></div>
    <div><span>Tax:</span><span>${formatMoney(inv.totals.taxPrice)}</span></div>
    ${inv.totals.discountAmount > 0 ? `<div><span>Discount:</span><span>-${formatMoney(inv.totals.discountAmount)}</span></div>` : ''}
    <div class="total-row"><span>Total:</span><span>${formatMoney(inv.totals.totalPrice)}</span></div>
  </div>
</body>
</html>`;
}

/**
 * Generate a valid single-page PDF-1.4 document buffer for the order invoice.
 */
function generateInvoicePdf(order) {
  const inv = generateInvoiceData(order);

  const lines = [
    `INVOICE ${inv.invoiceNumber}`,
    `Order Number: ${inv.orderNumber}`,
    `Issued Date: ${new Date(inv.issuedAt).toISOString().slice(0, 10)}`,
    `Status: ${inv.orderStatus} | Payment: ${inv.paymentMethod} (${inv.paymentStatus})`,
    `------------------------------------------------------------`,
    `Customer: ${inv.customer.name} <${inv.customer.email}>`,
    `Ship To: ${inv.shippingAddress.street}, ${inv.shippingAddress.city}, ${inv.shippingAddress.state} ${inv.shippingAddress.zip}, ${inv.shippingAddress.country}`,
    `Shipping Method: ${inv.shippingMethod}`,
    `------------------------------------------------------------`,
    `Items:`,
    ...inv.items.map(
      (item, idx) =>
        `  ${idx + 1}. ${item.name} x${item.quantity} @ ${formatMoney(item.unitPrice)} = ${formatMoney(item.subtotal)}`
    ),
    `------------------------------------------------------------`,
    `Items Subtotal: ${formatMoney(inv.totals.itemsPrice)}`,
    `Shipping:       ${formatMoney(inv.totals.shippingPrice)}`,
    `Tax:            ${formatMoney(inv.totals.taxPrice)}`,
    ...(inv.totals.discountAmount > 0
      ? [`Discount:       -${formatMoney(inv.totals.discountAmount)}`]
      : []),
    `TOTAL:          ${formatMoney(inv.totals.totalPrice)}`,
  ];

  const textOps = [
    'BT',
    '/F1 11 Tf',
    '50 760 Td',
    '16 TL',
    ...lines.map((line, i) => `${i === 0 ? '' : 'T* '}(${escapePdfText(line)}) Tj`),
    'ET',
  ].join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(textOps, 'utf8')} >>\nstream\n${textOps}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

module.exports = {
  generateInvoiceData,
  generateInvoiceHtml,
  generateInvoicePdf,
};
