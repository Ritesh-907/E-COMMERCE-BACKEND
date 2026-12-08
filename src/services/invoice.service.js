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
  const storeName = process.env.STORE_NAME || process.env.APP_NAME || 'YOUR STORE NAME';
  const storeAddr = process.env.STORE_ADDRESS || '123 Business Street, City, State ZIP';
  const storeContact = process.env.STORE_CONTACT || 'support@yourstore.com | www.yourstore.com';
  const fmtDate = (d) =>
    new Date(d || Date.now()).toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
  const cap = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : '-');
  const payMethodLabel = inv.paymentMethod === 'cod' ? 'COD' : cap(inv.paymentMethod || 'card');
  const shipLabel = `${cap(inv.shippingMethod || 'standard')} Shipping`;
  const shipShort = cap(inv.shippingMethod || 'standard');

  const rows = inv.items
    .map(
      (i, idx) => `
      <tr>
        <td style="color:#64748b;">${idx + 1}</td>
        <td>
          <div style="font-weight:600;color:#0f172a;">${escapeHtml(i.name)}</div>
          ${i.sku ? `<div style="font-size:12px;color:#64748b;">SKU: ${escapeHtml(i.sku)}</div>` : ''}
        </td>
        <td style="text-align:center;">${i.quantity}</td>
        <td style="text-align:right;">${formatMoney(i.unitPrice)}</td>
        <td style="text-align:right;font-weight:600;">${formatMoney(i.subtotal)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Invoice ${escapeHtml(inv.invoiceNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; background: #ffffff; }
    .header { background: #0f172a; color: #ffffff; padding: 28px 40px; border-bottom: 5px solid #2563eb; display: flex; justify-content: space-between; align-items: flex-start; }
    .header h1 { margin: 0; font-size: 26px; letter-spacing: 0.02em; }
    .muted { color: #94a3b8; font-size: 13px; line-height: 1.5; }
    .container { padding: 28px 40px; max-width: 900px; margin: 0 auto; }
    .cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .card { background: #f1f5f9; border-radius: 8px; padding: 12px 14px; }
    .card-label { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; margin-bottom: 4px; }
    .card-val { font-size: 14px; font-weight: 700; color: #0f172a; }
    .cols { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-bottom: 24px; }
    .col-title { font-size: 11px; font-weight: 700; color: #2563eb; text-transform: uppercase; margin-bottom: 6px; }
    .badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; }
    .badge-paid { background: #dcfce7; color: #15803d; }
    .badge-warn { background: #fef3c7; color: #b45309; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
    thead th { background: #0f172a; color: #ffffff; padding: 10px 12px; font-size: 11px; text-transform: uppercase; text-align: left; }
    tbody td { border-bottom: 1px solid #e2e8f0; padding: 12px; font-size: 14px; vertical-align: top; }
    .lower { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 28px; }
    .pay-box { background: #f1f5f9; border-radius: 8px; padding: 16px; width: 280px; font-size: 13px; }
    .pay-row { display: flex; justify-content: space-between; margin-top: 8px; }
    .totals { width: 300px; margin-left: auto; font-size: 14px; }
    .totals-row { display: flex; justify-content: space-between; padding: 5px 0; color: #475569; }
    .total-banner { background: #2563eb; color: #ffffff; border-radius: 8px; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; font-weight: 700; font-size: 18px; margin-top: 10px; }
    .paid-note { text-align: right; font-size: 12px; font-weight: 700; color: #15803d; margin-top: 8px; }
    .notes { font-size: 12px; color: #64748b; line-height: 1.6; }
    .footer { background: #0f172a; color: #94a3b8; padding: 14px 40px; font-size: 12px; display: flex; justify-content: space-between; margin-top: 32px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(storeName.toUpperCase())}</h1>
      <div class="muted">${escapeHtml(storeAddr)}<br/>${escapeHtml(storeContact)}</div>
    </div>
    <div style="text-align:right;">
      <h1>INVOICE</h1>
      <div class="muted">${escapeHtml(inv.invoiceNumber)}</div>
    </div>
  </div>
  <div class="container">
    <div class="cards">
      <div class="card"><div class="card-label">Issue Date</div><div class="card-val">${escapeHtml(fmtDate(inv.issuedAt))}</div></div>
      <div class="card"><div class="card-label">Order Number</div><div class="card-val">${escapeHtml(inv.orderNumber)}</div></div>
      <div class="card"><div class="card-label">Payment Method</div><div class="card-val">${escapeHtml(payMethodLabel)}</div></div>
      <div class="card"><div class="card-label">Shipping Method</div><div class="card-val">${escapeHtml(shipLabel)}</div></div>
    </div>
    <div class="cols">
      <div>
        <div class="col-title">Billed To</div>
        <strong>${escapeHtml(inv.customer.name)}</strong><br/>
        <span style="font-size:13px;color:#64748b;">${escapeHtml(inv.customer.email)}</span>
      </div>
      <div>
        <div class="col-title">Ship To</div>
        <strong>${escapeHtml(inv.customer.name)}</strong><br/>
        <span style="font-size:13px;color:#64748b;">
          ${escapeHtml(inv.shippingAddress.street)}<br/>
          ${escapeHtml([inv.shippingAddress.city, inv.shippingAddress.state, inv.shippingAddress.zip].filter(Boolean).join(', '))}<br/>
          ${escapeHtml(inv.shippingAddress.country)}
        </span>
      </div>
      <div>
        <div class="col-title">Status</div>
        <div style="margin-bottom:6px;font-size:13px;">Payment <span class="badge ${inv.paymentStatus === 'paid' ? 'badge-paid' : 'badge-warn'}">${escapeHtml(inv.paymentStatus)}</span></div>
        <div style="font-size:13px;">Order <span class="badge ${inv.orderStatus === 'delivered' ? 'badge-paid' : 'badge-warn'}">${escapeHtml(inv.orderStatus)}</span></div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:36px;">#</th>
          <th>Item Description</th>
          <th style="text-align:center;">Qty</th>
          <th style="text-align:right;">Unit Price</th>
          <th style="text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="lower">
      <div class="pay-box">
        <div class="col-title">Payment Summary</div>
        <div class="pay-row"><span style="color:#64748b;">Method</span><strong>${escapeHtml(payMethodLabel)}</strong></div>
        <div class="pay-row"><span style="color:#64748b;">Status</span><strong>${escapeHtml(cap(inv.paymentStatus))}</strong></div>
        <div class="pay-row"><span style="color:#64748b;">Amount paid</span><strong>${formatMoney(inv.totals.totalPrice)}</strong></div>
        <div class="pay-row"><span style="color:#64748b;">Paid on</span><strong>${escapeHtml(fmtDate(inv.issuedAt))}</strong></div>
      </div>
      <div class="totals">
        <div class="totals-row"><span>Items Subtotal</span><span>${formatMoney(inv.totals.itemsPrice)}</span></div>
        <div class="totals-row"><span>Shipping (${escapeHtml(shipShort)})</span><span>${formatMoney(inv.totals.shippingPrice)}</span></div>
        <div class="totals-row"><span>Tax</span><span>${formatMoney(inv.totals.taxPrice)}</span></div>
        ${inv.totals.discountAmount > 0 ? `<div class="totals-row"><span>Discount</span><span style="color:#15803d;">-${formatMoney(inv.totals.discountAmount)}</span></div>` : ''}
        <div class="total-banner"><span>TOTAL</span><span>${formatMoney(inv.totals.totalPrice)}</span></div>
        <div class="paid-note">${inv.paymentStatus === 'paid' ? `Paid in full via ${escapeHtml(payMethodLabel)} - Balance due: $0.00` : `Balance due: ${formatMoney(inv.totals.totalPrice)}`}</div>
      </div>
    </div>
    <div class="notes">
      <strong style="color:#0f172a;">Notes &amp; Terms</strong><br/>
      - Thank you for shopping with us! Your order is being processed and will ship soon.<br/>
      - Returns are accepted within 7 days of delivery for unused items in original packaging.<br/>
      - For questions about this invoice, contact support@yourstore.com and quote the order number.
    </div>
  </div>
  <div class="footer">
    <span>This is a computer-generated invoice and does not require a signature.</span>
    <span>${escapeHtml(inv.invoiceNumber)} | Page 1 of 1</span>
  </div>
</body>
</html>`;
}

/**
 * Generate a valid single-page PDF-1.4 document buffer for the order invoice.
 */
function generateInvoicePdf(order) {
  const inv = generateInvoiceData(order);

  const storeName = process.env.STORE_NAME || process.env.APP_NAME || 'YOUR STORE NAME';
  const storeAddr = process.env.STORE_ADDRESS || '123 Business Street, City, State ZIP';
  const storeContact = process.env.STORE_CONTACT || 'support@yourstore.com | www.yourstore.com';

  const fmtDate = (d) =>
    new Date(d || Date.now()).toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });

  const cap = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : '-');
  const payMethodLabel = inv.paymentMethod === 'cod' ? 'COD' : cap(inv.paymentMethod || 'card');
  const shipLabel = `${cap(inv.shippingMethod || 'standard')} Shipping`;
  const shipShort = cap(inv.shippingMethod || 'standard');

  // Approximate Helvetica string width in points for right/center alignment
  const textWidth = (str, size, bold = false) =>
    String(str || '').length * size * (bold ? 0.54 : 0.5);

  const ops = [];
  const rgb = (r, g, b) => `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;

  const rect = (x, y, w, h, r, g, b) => {
    ops.push(`${rgb(r, g, b)} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  };

  const roundRect = (x, y, w, h, rad, r, g, b) => {
    const k = rad * 0.55228;
    ops.push(
      `${rgb(r, g, b)} rg`,
      `${(x + rad).toFixed(1)} ${y.toFixed(1)} m`,
      `${(x + w - rad).toFixed(1)} ${y.toFixed(1)} l`,
      `${(x + w - rad + k).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + rad - k).toFixed(1)} ${(x + w).toFixed(1)} ${(y + rad).toFixed(1)} c`,
      `${(x + w).toFixed(1)} ${(y + h - rad).toFixed(1)} l`,
      `${(x + w).toFixed(1)} ${(y + h - rad + k).toFixed(1)} ${(x + w - rad + k).toFixed(1)} ${(y + h).toFixed(1)} ${(x + w - rad).toFixed(1)} ${(y + h).toFixed(1)} c`,
      `${(x + rad).toFixed(1)} ${(y + h).toFixed(1)} l`,
      `${(x + rad - k).toFixed(1)} ${(y + h).toFixed(1)} ${x.toFixed(1)} ${(y + h - rad + k).toFixed(1)} ${x.toFixed(1)} ${(y + h - rad).toFixed(1)} c`,
      `${x.toFixed(1)} ${(y + rad).toFixed(1)} l`,
      `${x.toFixed(1)} ${(y + rad - k).toFixed(1)} ${(x + rad - k).toFixed(1)} ${y.toFixed(1)} ${(x + rad).toFixed(1)} ${y.toFixed(1)} c`,
      'f'
    );
  };

  const hLine = (x1, x2, y, r, g, b, lw = 0.75) => {
    ops.push(`${lw} w ${rgb(r, g, b)} RG ${x1.toFixed(1)} ${y.toFixed(1)} m ${x2.toFixed(1)} ${y.toFixed(1)} l S`);
  };

  const text = (str, x, y, size, r, g, b, bold = false) => {
    const font = bold ? '/F2' : '/F1';
    ops.push(`BT ${font} ${size} Tf ${rgb(r, g, b)} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${escapePdfText(str)}) Tj ET`);
  };

  const rightText = (str, rightX, y, size, r, g, b, bold = false) => {
    const w = textWidth(str, size, bold);
    text(str, rightX - w, y, size, r, g, b, bold);
  };

  const centerText = (str, centerX, y, size, r, g, b, bold = false) => {
    const w = textWidth(str, size, bold);
    text(str, centerX - w / 2, y, size, r, g, b, bold);
  };

  const badge = (label, x, y, bg, fg) => {
    const upper = String(label || '-').toUpperCase();
    const w = Math.max(44, textWidth(upper, 7.5, true) + 18);
    roundRect(x, y - 4, w, 15, 7, bg[0], bg[1], bg[2]);
    centerText(upper, x + w / 2, y + 1, 7.5, fg[0], fg[1], fg[2], true);
  };

  // ── 1. Top Header Banner ───────────────────────────────────────────────────
  rect(0, 676, 612, 116, 15, 23, 42);
  rect(0, 670, 612, 6, 37, 99, 235);

  text(storeName.toUpperCase(), 42, 742, 19, 255, 255, 255, true);
  text(storeAddr, 42, 722, 9, 148, 163, 184, false);
  text(storeContact, 42, 707, 9, 148, 163, 184, false);

  rightText('INVOICE', 570, 738, 22, 255, 255, 255, true);
  rightText(inv.invoiceNumber, 570, 718, 10, 148, 163, 184, false);

  // ── 2. Four Info Cards ─────────────────────────────────────────────────────
  const cards = [
    { label: 'ISSUE DATE', value: fmtDate(inv.issuedAt) },
    { label: 'ORDER NUMBER', value: inv.orderNumber },
    { label: 'PAYMENT METHOD', value: payMethodLabel },
    { label: 'SHIPPING METHOD', value: shipLabel },
  ];
  cards.forEach((c, idx) => {
    const cx = 42 + idx * 134;
    roundRect(cx, 602, 126, 48, 6, 241, 245, 249);
    text(c.label, cx + 10, 634, 7, 100, 116, 139, true);
    text(c.value, cx + 10, 615, 9.5, 15, 23, 42, true);
  });

  // ── 3. Billed To / Ship To / Status ────────────────────────────────────────
  text('BILLED TO', 42, 575, 8, 37, 99, 235, true);
  text(inv.customer.name, 42, 557, 10.5, 15, 23, 42, true);
  if (inv.customer.email) text(inv.customer.email, 42, 542, 9, 100, 116, 139, false);

  text('SHIP TO', 216, 575, 8, 37, 99, 235, true);
  text(inv.customer.name, 216, 557, 10.5, 15, 23, 42, true);
  const addrLine2 = [inv.shippingAddress.city, inv.shippingAddress.state, inv.shippingAddress.zip]
    .filter(Boolean)
    .join(', ');
  if (inv.shippingAddress.street) text(inv.shippingAddress.street, 216, 542, 9, 100, 116, 139, false);
  if (addrLine2) text(addrLine2, 216, 529, 9, 100, 116, 139, false);
  if (inv.shippingAddress.country) text(inv.shippingAddress.country, 216, 516, 9, 100, 116, 139, false);

  text('STATUS', 392, 575, 8, 37, 99, 235, true);
  text('Payment', 392, 556, 9, 100, 116, 139, false);
  const payTone =
    inv.paymentStatus === 'paid'
      ? { bg: [220, 252, 231], fg: [21, 128, 61] }
      : inv.paymentStatus === 'failed' || inv.paymentStatus === 'refunded'
      ? { bg: [254, 226, 226], fg: [185, 28, 28] }
      : { bg: [254, 243, 199], fg: [180, 83, 9] };
  badge(inv.paymentStatus, 444, 556, payTone.bg, payTone.fg);

  text('Order', 392, 534, 9, 100, 116, 139, false);
  const ordTone =
    inv.orderStatus === 'delivered'
      ? { bg: [220, 252, 231], fg: [21, 128, 61] }
      : inv.orderStatus === 'cancelled'
      ? { bg: [254, 226, 226], fg: [185, 28, 28] }
      : { bg: [254, 243, 199], fg: [180, 83, 9] };
  badge(inv.orderStatus, 444, 534, ordTone.bg, ordTone.fg);

  // ── 4. Items Table ─────────────────────────────────────────────────────────
  roundRect(42, 472, 528, 24, 5, 15, 23, 42);
  text('#', 52, 480, 8, 255, 255, 255, true);
  text('ITEM DESCRIPTION', 78, 480, 8, 255, 255, 255, true);
  centerText('QTY', 376, 480, 8, 255, 255, 255, true);
  rightText('UNIT PRICE', 480, 480, 8, 255, 255, 255, true);
  rightText('AMOUNT', 558, 480, 8, 255, 255, 255, true);

  let y = 452;
  const maxItems = Math.min(inv.items.length, 8);
  for (let i = 0; i < maxItems; i++) {
    const item = inv.items[i];
    text(String(i + 1), 52, y, 9.5, 100, 116, 139, false);
    text(item.name, 78, y, 9.5, 15, 23, 42, true);
    centerText(String(item.quantity), 376, y, 9.5, 15, 23, 42, false);
    rightText(formatMoney(item.unitPrice), 480, y, 9.5, 15, 23, 42, false);
    rightText(formatMoney(item.subtotal), 558, y, 9.5, 15, 23, 42, true);

    if (item.sku) {
      text(`SKU: ${item.sku}`, 78, y - 12, 8, 100, 116, 139, false);
    }
    const rowBottom = item.sku ? y - 22 : y - 14;
    hLine(42, 570, rowBottom, 226, 232, 240, 0.75);
    y = rowBottom - 16;
  }

  // ── 5. Payment Summary & Totals ────────────────────────────────────────────
  const summaryTop = Math.min(y - 4, 370);
  roundRect(42, summaryTop - 92, 210, 96, 6, 241, 245, 249);
  text('PAYMENT SUMMARY', 56, summaryTop - 14, 8, 37, 99, 235, true);
  text('Method', 56, summaryTop - 32, 8.5, 100, 116, 139, false);
  rightText(payMethodLabel, 238, summaryTop - 32, 8.5, 15, 23, 42, true);
  text('Status', 56, summaryTop - 48, 8.5, 100, 116, 139, false);
  rightText(cap(inv.paymentStatus), 238, summaryTop - 48, 8.5, 15, 23, 42, true);
  text('Amount paid', 56, summaryTop - 64, 8.5, 100, 116, 139, false);
  rightText(formatMoney(inv.totals.totalPrice), 238, summaryTop - 64, 8.5, 15, 23, 42, true);
  text('Paid on', 56, summaryTop - 80, 8.5, 100, 116, 139, false);
  rightText(fmtDate(inv.issuedAt), 238, summaryTop - 80, 8.5, 15, 23, 42, true);

  let ty = summaryTop - 10;
  text('Items Subtotal', 348, ty, 9.5, 100, 116, 139, false);
  rightText(formatMoney(inv.totals.itemsPrice), 570, ty, 9.5, 15, 23, 42, false);
  ty -= 18;
  text(`Shipping (${shipShort})`, 348, ty, 9.5, 100, 116, 139, false);
  rightText(formatMoney(inv.totals.shippingPrice), 570, ty, 9.5, 15, 23, 42, false);
  ty -= 18;
  text('Tax', 348, ty, 9.5, 100, 116, 139, false);
  rightText(formatMoney(inv.totals.taxPrice), 570, ty, 9.5, 15, 23, 42, false);
  if (inv.totals.discountAmount > 0) {
    ty -= 18;
    text('Discount', 348, ty, 9.5, 100, 116, 139, false);
    rightText(`-${formatMoney(inv.totals.discountAmount)}`, 570, ty, 9.5, 21, 128, 61, false);
  }

  const totalBarY = ty - 38;
  roundRect(344, totalBarY, 226, 30, 6, 37, 99, 235);
  text('TOTAL', 358, totalBarY + 10, 10, 255, 255, 255, true);
  rightText(formatMoney(inv.totals.totalPrice), 556, totalBarY + 9, 13.5, 255, 255, 255, true);

  if (inv.paymentStatus === 'paid') {
    rightText(`Paid in full via ${payMethodLabel} - Balance due: $0.00`, 570, totalBarY - 16, 8.5, 21, 128, 61, true);
  } else {
    rightText(`Balance due: ${formatMoney(inv.totals.totalPrice)}`, 570, totalBarY - 16, 8.5, 180, 83, 9, true);
  }

  // ── 6. Notes & Terms ───────────────────────────────────────────────────────
  const notesY = Math.min(summaryTop - 130, totalBarY - 46);
  text('Notes & Terms', 42, notesY, 9.5, 15, 23, 42, true);
  text('- Thank you for shopping with us! Your order is being processed and will ship soon.', 42, notesY - 16, 8.5, 100, 116, 139, false);
  text('- Returns are accepted within 7 days of delivery for unused items in original packaging.', 42, notesY - 30, 8.5, 100, 116, 139, false);
  text('- For questions about this invoice, contact support@yourstore.com and quote the order number.', 42, notesY - 44, 8.5, 100, 116, 139, false);

  // ── 7. Footer Banner ───────────────────────────────────────────────────────
  rect(0, 0, 612, 40, 15, 23, 42);
  text('This is a computer-generated invoice and does not require a signature.', 42, 16, 8.5, 148, 163, 184, false);
  rightText(`${inv.invoiceNumber} | Page 1 of 1`, 570, 16, 8.5, 148, 163, 184, false);

  const textOps = ops.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(textOps, 'utf8')} >>\nstream\n${textOps}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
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
