# 10. Shopping Cart (`/cart`)

## 1. Core Concept & Problem Solved

Shopping carts sit between browsing and checkout. Prices and stock change continuously while items sit in a user's cart, so the cart controller never trusts stale cached cart figures:
- **Live Price & Availability Sync** — every `GET /cart` and cart mutation strips deleted/unpublished products and refreshes `item.price` against current `Product.price`.
- **Stock Capping** — prevents adding or updating quantities beyond available `product.stock`.
- **Server-Validated Coupons** — stores a `coupon` reference validated through `couponService.validateAndApplyCoupon(...)` against live cart totals.

---

## 2. Cart Lifecycle & Price Sync Flow

```mermaid
flowchart TD
  Client["Client Request (protect required)"] --> Route["cart.routes (Joi validation)"]
  Route --> Mutate{"Add / Update / Remove / Coupon"}
  Mutate --> CheckStock["Verify Product.isPublished & stock >= qty"]
  CheckStock --> Save["Save Cart document (user-scoped)"]
  Save --> Pop["getPopulatedCart(userId)"]
  Pop --> Clean["Remove deleted/unpublished items"]
  Clean --> Sync["Sync item.price = product.price if changed"]
  Sync --> Totals["Compute virtuals: totalItems & totalAmount"]
```

---

## 3. Code Walkthrough

### Routes & Inline Validation ([src/routes/cart.routes.js](../src/routes/cart.routes.js))
- Every route is authenticated (`router.use(protect)`).
- Inline Joi schemas enforce strict bounds:
  - `addToCartSchema`: 24-hex `productId`, integer `quantity` (`1..100`, default `1`).
  - `updateCartItemSchema`: integer `quantity` (`0..100`, where `0` removes the line item).
  - `applyCouponSchema`: uppercase trimmed coupon `code` (`3..20` chars).

### Controller ([src/controllers/cart.controller.js](../src/controllers/cart.controller.js))
- **`getPopulatedCart`** ([lines 26-54](../src/controllers/cart.controller.js#L26-L54)): Populates product metadata and active coupon, drops items whose product disappeared or became unpublished, syncs live `item.price`, and saves only if `modified === true`.
- **`addToCart`** ([lines 77-120](../src/controllers/cart.controller.js#L77-L120)): If the product is already in the cart, caps `existing.quantity + quantity` at `product.stock` instead of overflowing available stock.
- **`updateCartItem`** ([lines 124-149](../src/controllers/cart.controller.js#L124-L149)): Pulls subdocument via `cart.items.pull(itemId)` when `quantity === 0`, otherwise verifies `quantity <= product.stock`.
- **`applyCoupon` & `removeCoupon`** ([lines 174-204](../src/controllers/cart.controller.js#L174-L204)): Ensures cart is non-empty, delegates discount math and per-user/date rules to `couponService.validateAndApplyCoupon`, and saves `cart.coupon`.

---

## 4. Data Model & Virtuals

- **[src/models/Cart.js](../src/models/Cart.js)** stores one Cart document per user (`user: { unique: true }`), an `items[]` subdocument array, optional `coupon` reference, and virtual getters `totalItems` and `totalAmount`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 09 - Categories](./09-categories.md) | [Next: 11 - Wishlist](./11-wishlist.md)
