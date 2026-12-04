# 09. Categories (`/categories`)

## 1. Core Concept & Problem Solved

E-commerce storefronts organize products into multi-level hierarchies (e.g., `Electronics -> Laptops -> Gaming Laptops`) while keeping public read queries extremely fast and safe from orphaned products:
- **Flat or Nested Tree Views** — `GET /api/v1/categories` returns a flat list by default or a nested parent-child tree with `?format=tree`.
- **Redis Caching + Auto-Invalidation** — cached under `categories:all` (`cacheService.remember` + middleware `cache(3600)`), cleared automatically on admin create/update/delete.
- **Internationalization (`i18n`)** — translates category fields using `req.locale` (`?lang=es` or `Accept-Language`).
- **Referential Integrity Guards** — blocks deleting any category that still owns products or child subcategories.

---

## 2. Category Read & Tree Build Flow

```mermaid
flowchart TD
  Req["GET /api/v1/categories?format=tree&lang=es"] --> Cache["cache(3600) + cacheService.remember('categories:all')"]
  Cache --> DB["Category.find({ isActive: true }).sort('order name')"]
  DB --> Localize["currencyService.localizeDocument(cat, req.locale)"]
  Localize --> Format{"format === 'tree'?"}
  Format -->|Yes| Tree["buildTree() -> Nest children under parent._id"]
  Format -->|No| Flat["Return flat localized list"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/category.routes.js](../src/routes/category.routes.js))
- Public `GET /` (cached for 1 hour) and `GET /:id` (accepts both MongoDB ObjectId and URL `slug`).
- Admin-only (`authorize('admin')`) `POST /`, `PATCH /:id`, and `DELETE /:id` with `uploadSingle('image')`.

### Controller ([src/controllers/category.controller.js](../src/controllers/category.controller.js))
- **`getAllCategories`** ([lines 23-45](../src/controllers/category.controller.js#L23-L45)): Loads active categories from Redis or MongoDB, applies `currencyService.localizeDocument(c, locale)`, and optionally transforms into a tree via `buildTree()` ([lines 159-177](../src/controllers/category.controller.js#L159-L177)) in $O(n)$ time using an ID lookup map.
- **`getCategoryById`** ([lines 49-67](../src/controllers/category.controller.js#L49-L67)): Resolves either `_id` or `slug` and attaches published `productCount`.
- **`updateCategory`** ([lines 90-116](../src/controllers/category.controller.js#L90-L116)): Replaces old Cloudinary image (`uploadService.deleteImage`), triggers pre-save slug regeneration if `name` changed, and clears `categories:all`.
- **`deleteCategory`** ([lines 120-155](../src/controllers/category.controller.js#L120-L155)): Rejects deletion with `400` if `Product.countDocuments({ category: id }) > 0` or `Category.countDocuments({ parent: id }) > 0`, preventing broken product references or orphaned branches.

---

## 4. Data Model

- **[src/models/Category.js](../src/models/Category.js)** stores `name`, auto-generated `slug`, optional `parent` self-reference (`ObjectId`), `order`, `image`, `isActive`, and localized `translations`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 08 - Reviews](./08-reviews.md) | [Next: 10 - Shopping Cart](./10-shopping-cart.md)
