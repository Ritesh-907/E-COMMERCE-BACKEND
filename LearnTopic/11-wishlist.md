# 11. Wishlist (`/wishlist`)

## 1. Core Concept & Problem Solved

Wishlists let authenticated shoppers save published products for later and promote them directly into their cart in one action:
- **Idempotent Set Operations** — uses MongoDB `$addToSet` and `$pull` with `{ upsert: true }` so adding the same product twice never creates duplicate entries.
- **Capacity Guard** — caps total saved items at `MAX_WISHLIST_ITEMS` to keep user documents bounded.
- **One-Click Move to Cart** — validates stock and moves the item from `Wishlist` to `Cart` concurrently.

---

## 2. Wishlist Operations Flow

```mermaid
flowchart TD
  Req["POST /api/v1/wishlist/:productId/move-to-cart"] --> Pub{"Product published & stock >= 1?"}
  Pub -->|No| Err["400 Out of Stock or 404 Unavailable"]
  Pub -->|Yes| UpsertCart["Add/Increment item in Cart (capped at stock)"]
  UpsertCart --> Pull["Promise.all: cart.save() + Wishlist $pull productId"]
  Pull --> Done["200 OK: Product moved to cart"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/wishlist.routes.js](../src/routes/wishlist.routes.js))
- Authenticated (`router.use(protect)`), with Joi validation for `POST /` (`productId` 24-hex ObjectId).
- Endpoints: `GET /`, `POST /`, `DELETE /:productId`, and `POST /:productId/move-to-cart`.

### Controller ([src/controllers/wishlist.controller.js](../src/controllers/wishlist.controller.js))
- **`getWishlist`** ([lines 19-33](../src/controllers/wishlist.controller.js#L19-L33)): Populates `products` and filters out deleted or unpublished products before returning `{ wishlist, count }`.
- **`addToWishlist`** ([lines 37-65](../src/controllers/wishlist.controller.js#L37-L65)): Checks product availability (`isPublished`), enforces `MAX_WISHLIST_ITEMS`, and performs `Wishlist.findOneAndUpdate({ user }, { $addToSet: { products: productId } }, { upsert: true })`.
- **`removeFromWishlist`** ([lines 69-83](../src/controllers/wishlist.controller.js#L69-L83)): Atomically removes via `$pull`.
- **`moveToCart`** ([lines 87-127](../src/controllers/wishlist.controller.js#L87-L127)): Verifies `product.stock >= 1`, updates or pushes the item on `Cart`, and runs `cart.save()` alongside `Wishlist.findOneAndUpdate(..., { $pull })` in `Promise.all`.

---

## 4. Data Model

- **[src/models/Wishlist.js](../src/models/Wishlist.js)** stores one document per `user` containing a `products` array referencing `Product`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 10 - Shopping Cart](./10-shopping-cart.md) | [Next: 12 - Orders, Reservations & Invoices](./12-orders-reservations-invoices.md)
