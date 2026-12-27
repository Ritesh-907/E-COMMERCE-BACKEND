'use strict';

/**
 * services/bulk.service.js — Bulk Product Import & Catalog/Order Export
 * ========================================================================
 * Supports CSV and JSON payloads with row-level validation, SKU upsert,
 * and seller-scoped isolation.
 */

const mongoose = require('mongoose');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Order = require('../models/Order');
const SubOrder = require('../models/SubOrder');
const cacheService = require('./cache.service');
const AppError = require('../utils/AppError');

// ── RFC-4180 CSV parser & serializer ──────────────────────────────────────────

function parseCsv(csvText) {
  const text = String(csvText || '').replace(/^\uFEFF/, '').trim();
  if (!text) return [];

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim());
  const records = [];

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    if (cols.length === 1 && cols[0] === '') continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] !== undefined ? cols[idx] : '';
    });
    records.push(obj);
  }

  return records;
}

function escapeCsvCell(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers, rows) {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(row[h])).join(',')
  );
  return [headerLine, ...dataLines].join('\n');
}

// ── importProducts ────────────────────────────────────────────────────────────

async function importProducts(rows, actorUser) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new AppError('No product rows provided for import.', 400);
  }
  if (rows.length > 500) {
    throw new AppError('Bulk import is limited to 500 products per batch.', 400);
  }

  const isAdmin = ['admin', 'super-admin'].includes(actorUser.role);

  // Pre-load categories for name/slug lookup
  const categories = await Category.find().select('_id name slug').lean();
  const catById = new Map(categories.map((c) => [c._id.toString(), c._id]));
  const catByKey = new Map();
  for (const c of categories) {
    if (c.slug) catByKey.set(c.slug.toLowerCase(), c._id);
    if (c.name) catByKey.set(c.name.toLowerCase(), c._id);
  }

  let importedCount = 0;
  let updatedCount = 0;
  const errors = [];

  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i];
    const rowNum = i + 1;

    try {
      const name = String(raw.name || '').trim();
      const description = String(raw.description || '').trim();
      const price = Number(raw.price);
      const stock = raw.stock !== undefined && raw.stock !== '' ? Number(raw.stock) : 0;
      const sku = raw.sku ? String(raw.sku).trim().toUpperCase() : undefined;
      const brand = raw.brand ? String(raw.brand).trim() : undefined;
      const isPublished =
        raw.isPublished === true ||
        String(raw.isPublished).toLowerCase() === 'true' ||
        raw.isPublished === '1';

      if (name.length < 3) {
        throw new Error('Name must be at least 3 characters.');
      }
      if (description.length < 20) {
        throw new Error('Description must be at least 20 characters.');
      }
      if (!Number.isFinite(price) || price <= 0) {
        throw new Error('Price must be a positive number.');
      }
      if (!Number.isInteger(stock) || stock < 0) {
        throw new Error('Stock must be a non-negative integer.');
      }

      const rawCat = String(raw.category || '').trim();
      let categoryId = null;
      if (mongoose.isValidObjectId(rawCat) && catById.has(rawCat)) {
        categoryId = catById.get(rawCat);
      } else if (rawCat && catByKey.has(rawCat.toLowerCase())) {
        categoryId = catByKey.get(rawCat.toLowerCase());
      }
      if (!categoryId) {
        throw new Error(`Unknown category "${rawCat}".`);
      }

      const tags = Array.isArray(raw.tags)
        ? raw.tags
        : typeof raw.tags === 'string' && raw.tags.trim()
          ? raw.tags.split('|').map((t) => t.trim()).filter(Boolean)
          : [];
      function buildImages(row) {
        const raw = row.imageUrl ?? row.images ?? "";
        const urls = Array.isArray(raw) ? raw : String(raw).split("|");

        return urls
          .map((u) => (typeof u === "string" ? u.trim() : u?.url))
          .filter((u) => u && /^https?:\/\//i.test(u))
          .map((url) => ({ url, public_id: null }));
      }
      if (sku) {
        const existing = await Product.findOne({ sku });
        if (existing) {
          if (!isAdmin && existing.seller?.toString() !== actorUser._id.toString()) {
            throw new Error(`SKU "${sku}" belongs to another seller.`);
          }
          existing.name = name;
          existing.description = description;
          existing.price = price;
          existing.stock = stock;
          existing.category = categoryId;
          if (brand !== undefined) existing.brand = brand;
          if (tags.length > 0) existing.tags = tags;
          if (raw.isPublished !== undefined && raw.isPublished !== '') {
            existing.isPublished = isPublished;
          }
          await existing.save();
          updatedCount++;
          continue;
        }
      }

      await Product.create({
        name,
        description,
        price,
        stock,
        sku,
        brand,
        category: categoryId,
        tags,
        isPublished,
        seller: actorUser._id,
        images: buildImages(raw)
      });
      importedCount++;
    } catch (err) {
      errors.push({ row: rowNum, sku: raw?.sku || null, error: err.message });
    }
  }

  await Promise.all([
    cacheService.flush('cache:/api/v1/products*'),
    cacheService.flush('cache:/api/v1/categories*'),
  ]);

  return {
    totalRows: rows.length,
    importedCount,
    updatedCount,
    failedCount: errors.length,
    errors,
  };
}

// ── exportProducts ────────────────────────────────────────────────────────────

async function exportProducts(actorUser, { format = 'csv', category, isPublished } = {}) {
  const isAdmin = ['admin', 'super-admin'].includes(actorUser.role);
  const filter = isAdmin ? {} : { seller: actorUser._id };

  if (category && mongoose.isValidObjectId(category)) {
    filter.category = category;
  }
  if (isPublished !== undefined) {
    filter.isPublished = isPublished === 'true' || isPublished === true;
  }

  const products = await Product.find(filter)
    .sort({ createdAt: -1 })
    .populate('category', 'name slug')
    .lean();

  const records = products.map((p) => ({
    id: p._id.toString(),
    name: p.name,
    slug: p.slug,
    sku: p.sku || '',
    brand: p.brand || '',
    category: p.category?.name || '',
    price: p.price,
    stock: p.stock,
    sold: p.sold || 0,
    isPublished: Boolean(p.isPublished),
    description: p.description,
    tags: (p.tags || []).join('|'),
  }));

  if (String(format).toLowerCase() === 'json') {
    return { format: 'json', data: records };
  }

  const headers = [
    'id', 'name', 'slug', 'sku', 'brand', 'category',
    'price', 'stock', 'sold', 'isPublished', 'description', 'tags',
  ];
  return { format: 'csv', data: toCsv(headers, records) };
}

// ── exportOrders ──────────────────────────────────────────────────────────────

async function exportOrders(actorUser, { format = 'csv', status } = {}) {
  const isAdmin = ['admin', 'super-admin'].includes(actorUser.role);

  let records;
  let headers;

  if (isAdmin) {
    const filter = {};
    if (status) filter.orderStatus = status;

    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .populate('user', 'name email')
      .lean();

    headers = [
      'orderNumber', 'customerEmail', 'orderStatus', 'paymentMethod',
      'paymentStatus', 'shippingMethod', 'itemsPrice', 'shippingPrice',
      'taxPrice', 'discountAmount', 'totalPrice', 'createdAt',
    ];
    records = orders.map((o) => ({
      orderNumber: o.orderNumber,
      customerEmail: o.user?.email || '',
      orderStatus: o.orderStatus,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      shippingMethod: o.shippingMethod || 'standard',
      itemsPrice: o.itemsPrice,
      shippingPrice: o.shippingPrice,
      taxPrice: o.taxPrice,
      discountAmount: o.discountAmount || 0,
      totalPrice: o.totalPrice,
      createdAt: o.createdAt ? new Date(o.createdAt).toISOString() : '',
    }));
  } else {
    const filter = { seller: actorUser._id };
    if (status) filter.fulfillmentStatus = status;

    const subOrders = await SubOrder.find(filter)
      .sort({ createdAt: -1 })
      .populate('parentOrder', 'orderNumber paymentStatus')
      .populate('buyer', 'email')
      .lean();

    headers = [
      'subOrderNumber', 'parentOrderNumber', 'buyerEmail', 'fulfillmentStatus',
      'payoutStatus', 'itemsSubtotal', 'commissionAmount', 'sellerNetAmount', 'createdAt',
    ];
    records = subOrders.map((s) => ({
      subOrderNumber: s.subOrderNumber,
      parentOrderNumber: s.parentOrder?.orderNumber || '',
      buyerEmail: s.buyer?.email || '',
      fulfillmentStatus: s.fulfillmentStatus,
      payoutStatus: s.payoutStatus,
      itemsSubtotal: s.itemsSubtotal,
      commissionAmount: s.commissionAmount,
      sellerNetAmount: s.sellerNetAmount,
      createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : '',
    }));
  }

  if (String(format).toLowerCase() === 'json') {
    return { format: 'json', data: records };
  }
  return { format: 'csv', data: toCsv(headers, records) };
}

module.exports = {
  parseCsv,
  toCsv,
  importProducts,
  exportProducts,
  exportOrders,
};
