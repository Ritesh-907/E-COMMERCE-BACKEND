# 06. Products, Variants, Wholesale & Discovery (`/products`)

## 1. Core Concept & Problem Solved

An e-commerce catalog needs far more than simple CRUD:
- **Multi-SKU Variants** — one product ("Classic T-Shirt") can have multiple size/color SKUs (`VariantSchema`), each with its own price, image list, stock count, and `reserved` counter.
- **Wholesale Tiered Pricing** — quantity-based discounts (`bulkPricing`) for larger orders.
- **Single-Pass Faceted Search** — filters products AND calculates sidebar counts (categories, brands, price min/max, in-stock count, star rating buckets) in **one MongoDB `$facet` aggregation**.
- **Low-Latency Autocomplete & Personalized Discovery** — Redis-cached prefix suggestions, capped `RecentlyViewed` history, and co-purchase recommendations mined from past orders.

---

## 2. Search & Discovery Architecture

```mermaid
flowchart TD
  Query["GET /api/v1/products/search/facets?search=shirt&minPrice=20"] --> Match["$match: isPublished=true + search regex"]
  Match --> Facet["MongoDB $facet (Single DB Round-Trip)"]
  Facet --> R["results: filterMatch + sort + skip/limit + $lookup category"]
  Facet --> TC["totalCount: matching product count"]
  Facet --> C["categories: $group by category + count"]
  Facet --> B["brands: top 20 brands + count"]
  Facet --> P["priceRange: $min / $max price"]
  Facet --> S["inStockCount + ratingStats (4+, 3+, 2+, 1+)"]
```

---

## 3. Code Walkthrough

### Route Ordering & Ownership ([src/routes/product.routes.js](../src/routes/product.routes.js))
- **Nested routers**: Mounts `/:productId/reviews` (`reviewRouter`) and `/:productId/questions` (`questionRouter`) with `mergeParams: true`.
- **Static before dynamic**: `/featured`, `/search/facets`, `/search/autocomplete`, and `/recommendations/recently-viewed` are declared before `/:id` so Express does not treat `"featured"` as a product `:id`.
- **Caching & Limits**: `searchLimiter` guards catalog/search endpoints; `cache(3600)` caches `/featured` and `cache(300)` caches `/` listings in Redis.
- **RBAC + Ownership**: Creating (`POST /`) allows `admin` or `seller`; updating (`PATCH /:id`) enforces `checkOwnership(Product, 'seller')` so sellers can only edit their own items; deleting (`DELETE /:id`) is `admin`-only.

### Discovery Service ([src/services/discovery.service.js](../src/services/discovery.service.js))
- **`facetedSearch(query)`** ([lines 22-222](../src/services/discovery.service.js#L22-L222)):
  - Separates `baseMatch` (search text + published) from `filterMatch` (selected category, brand, price range, rating, `inStock`, tag) so sidebar facets remain informative even while filters narrow `results`.
  - Supports sorting by `price_asc`, `price_desc`, `rating`, `bestselling`, and `newest`.
- **`autocompleteProducts(q, limit)`** ([lines 227-256](../src/services/discovery.service.js#L227-L256)):
  - Caches prefix/partial matches under `autocomplete:<query>:<limit>` in Redis for **120 seconds** (`cacheService.remember`), prioritizing prefix matches on `name`, `brand`, and `sku`.
- **`recordProductView` & `getRecentlyViewed`** ([lines 261-306](../src/services/discovery.service.js#L261-L306)):
  - Tracks viewed products per authenticated user (`optionalAuth` on `GET /products/:id`), keeping the list deduplicated and capped at `MAX_RECENTLY_VIEWED = 20`.
- **`getFrequentlyBoughtTogether(productId)`** ([lines 312-372](../src/services/discovery.service.js#L312-L372)):
  - Aggregates non-cancelled `Order` documents containing `productId`, unwinds co-occurring items, ranks by `coOccurrences`, and falls back to top-selling same-category products when order history is sparse.

---

## 4. Data Model ([src/models/Product.js](../src/models/Product.js))

- **Top-level & Variant Inventory**: Both `Product` and each `VariantSchema` track `stock` and `reserved` separately (`available = stock - reserved`) so 15-minute checkout reservations never oversell.
- **Embedded `ImageSchema`**: Stores `{ url, public_id }` for Cloudinary/local asset management (`uploadMultiple('images', 5)`).
- **Safe Regex Escaping**: `escapeRegex()` in `discovery.service.js` neutralizes special regex characters in user search inputs, preventing ReDoS crashes.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 05 - Users & GDPR Privacy](./05-users-gdpr-privacy.md) | [Next: 07 - Product Q&A](./07-product-qa.md)
