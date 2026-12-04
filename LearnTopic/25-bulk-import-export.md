# 25. Bulk CSV/JSON Import & Export (`/bulk`)

## 1. Core Concept & Problem Solved

Sellers and catalog managers often manage hundreds of SKUs in spreadsheets. Importing or exporting 500 products via one-by-one API calls is slow and brittle. The Bulk engine provides:
- **Higher Payload Ceiling (`2mb`)**: [src/app.js](../src/app.js#L93-L96) mounts a `2mb` `express.json` parser specifically for `/api/v1/bulk` before the global `10kb` limit, and `bulkUpload` (`multer.memoryStorage`, `5 MB` cap) accepts `.csv` or `.json` file uploads.
- **Built-In RFC-4180 CSV Parser & Escaper**: Handles quoted fields, embedded commas, escaped double quotes (`""`), and UTF-8 BOM without external CSV dependencies.
- **Partial-Success Row Reporting & SKU Upsert**: Processes up to `500` rows per batch—if row 42 fails validation, rows 1–41 and 43+ still succeed while row 42 appears in `errors[]`.
- **Role-Scoped Isolation**: Admins export/import platform-wide; sellers can only upsert their own SKUs and export their own products/SubOrders.

---

## 2. Bulk Import Pipeline

```mermaid
flowchart TD
  Upload["POST /bulk/products/import (CSV/JSON file or JSON body)"] --> Multer["multer memoryStorage (max 5 MB, CSV/JSON only)"]
  Multer --> Parse["parseCsv() or JSON array (max 500 rows)"]
  Parse --> Preload["Preload Category map (ID, slug, name lookup)"]
  Preload --> Loop["For each row (1..N)"]
  Loop --> Val["Validate name, description, price, stock, category"]
  Val --> SKU{"Existing Product by SKU?"}
  SKU -->|Yes| Owner{"Admin or existing.seller == actor?"}
  Owner -->|Yes| Update["Update & save product (updatedCount++)"]
  Owner -->|No| RowErr["Push row error to errors[]"]
  SKU -->|No| Create["Product.create() (importedCount++)"]
  Loop --> Flush["cacheService.flush('cache:/api/v1/products*')"]
  Flush --> Summary["Return importedCount, updatedCount, failedCount, errors[]"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/bulk.routes.js](../src/routes/bulk.routes.js))
- Protected by `protect` and `authorize('admin', 'seller', 'super-admin')`.
- `POST /products/import` uses `bulkUpload.single('file')` + `auditLog('BULK_PRODUCTS_IMPORT')`.
- `GET /products/export` and `GET /orders/export` support CSV or JSON export formats.

### Service ([src/services/bulk.service.js](../src/services/bulk.service.js))
- **`parseCsv` & `toCsv`** ([lines 20-101](../src/services/bulk.service.js#L20-L101)): Pure JS RFC-4180 compliant parser and cell escaper (quotes fields containing `,`, `"`, `\r`, or `\n`).
- **`importProducts(rows, actorUser)`** ([lines 105-223](../src/services/bulk.service.js#L105-L223)):
  - Enforces a `500`-row batch limit to avoid request timeouts.
  - Resolves `category` flexibly by ObjectId, slug, or category name.
  - Supports pipe-delimited `tags` in CSV (`electronics|audio|wireless`).
  - Flushes `cache:/api/v1/products*` Redis keys once the batch finishes so catalog APIs reflect changes immediately.
- **`exportProducts`** ([lines 227-250+](../src/services/bulk.service.js#L227-L250)): Filters `{}` for admins vs `{ seller: actorUser._id }` for sellers.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 24 - Auto-Reorder Subscriptions](./24-subscriptions.md) | [Next: 26 - Feature Flags](./26-feature-flags.md)
