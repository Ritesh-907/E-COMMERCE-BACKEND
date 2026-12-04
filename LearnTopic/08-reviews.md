# 08. Reviews (`/reviews` & `/products/:productId/reviews`)

## 1. Core Concept & Problem Solved

Product reviews build trust only when spam is prevented and product star averages stay consistent automatically:
- **One review per user per product** — enforced both in controller logic and by a compound unique MongoDB index.
- **Verified Purchase Badge (`isVerified`)** — checks whether the reviewer actually has a paid, delivered `Order` containing that product.
- **Automatic Rating Recalculation** — Mongoose post-save and post-delete hooks recompute `Product.ratings.average` and `Product.ratings.count` automatically.
- **Image Attachments & Helpful Likes** — supports up to `MAX_REVIEW_IMAGES` (3) uploaded images and idempotent like toggles.

---

## 2. Review Submission & Rating Recalculation Flow

```mermaid
flowchart TD
  Post["POST /products/:productId/reviews"] --> DupCheck{"Existing Review by User?"}
  DupCheck -->|Yes| Err400["400 Already Reviewed"]
  DupCheck -->|No| VerifyOrder["Order.exists({ user, product, isPaid: true, delivered })"]
  VerifyOrder --> Upload["uploadMultiple('images', 3) -> Cloudinary"]
  Upload --> Save["Review.create({ ..., isVerified })"]
  Save --> Hook["Review post('save') Hook"]
  Hook --> Agg["Review.calcAverageRatings(productId)"]
  Agg --> UpdateProd["Update Product.ratings.average & ratings.count"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/review.routes.js](../src/routes/review.routes.js))
- Mounted both at `/api/v1/products/:productId/reviews` (using `mergeParams: true`) and directly at `/api/v1/reviews` for `PATCH /:id`, `DELETE /:id`, and `POST /:id/like`.
- `uploadMultiple('images', 3)` parses multipart image uploads before validation.

### Controller ([src/controllers/review.controller.js](../src/controllers/review.controller.js))
- **`getProductReviews`** ([lines 20-74](../src/controllers/review.controller.js#L20-L74)): Runs three queries in parallel (`Review.find` sorted by `newest` / `highest` / `liked`, `countDocuments`, and an `$group` aggregation by `rating`) to return paginated reviews alongside `{ 1: N, 2: N, 3: N, 4: N, 5: N }` rating distribution and `averageRating`.
- **`createReview`** ([lines 78-120](../src/controllers/review.controller.js#L78-L120)): Blocks duplicate reviews, computes `isVerified` from `Order.exists(...)`, uploads up to `MAX_REVIEW_IMAGES` via `uploadService.uploadMultipleImages`, and saves the `Review`.
- **`updateReview` & `deleteReview`** ([lines 124-193](../src/controllers/review.controller.js#L124-L193)): Enforce author or `admin` ownership, support adding/removing Cloudinary images (`deleteMultipleImages`), and trigger rating recalculation.
- **`likeReview`** ([lines 197-218](../src/controllers/review.controller.js#L197-L218)): Uses atomic `$addToSet` / `$pull` on `likes[]` so double-clicks cannot duplicate likes.

### Model Hooks ([src/models/Review.js](../src/models/Review.js))
- **Compound Unique Index** ([line 72](../src/models/Review.js#L72)): `{ product: 1, user: 1 }, { unique: true }`.
- **`calcAverageRatings(productId)`** ([lines 90-112](../src/models/Review.js#L90-L112)): Aggregates `$avg: '$rating'` rounded to 1 decimal place and updates `Product`.
- Triggered on `post('save')` and `post('deleteOne', { document: true, query: false })`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 07 - Product Q&A](./07-product-qa.md) | [Next: 09 - Categories](./09-categories.md)
