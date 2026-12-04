# 07. Product Q&A (`/products/:productId/questions`)

## 1. Core Concept & Problem Solved

Shoppers often have product-specific questions before buying ("Does this fit wide feet?", "Is a charger included?"). **Product Q&A** embeds a moderated question-and-answer thread directly under each product with:
- **Role & Purchase Badges**: Answers automatically tag whether the responder is the **Seller/Admin (`isSellerAnswer`)** or a **Verified Buyer (`isVerifiedBuyer`)**.
- **Community Upvoting**: Toggleable `helpful` votes sort the most useful answers to the top.
- **Automated Notifications**: Sellers get notified on new questions, and question authors get notified when answered.

---

## 2. Q&A Lifecycle Flow

```mermaid
sequenceDiagram
  actor Shopper
  actor Seller
  participant Router as "question.routes (mergeParams)"
  participant Ctrl as "question.controller"
  participant DB as "MongoDB (ProductQuestion & Order)"
  participant Notif as "notification.service"

  Shopper->>Router: POST /products/:productId/questions
  Router->>Ctrl: askQuestion()
  Ctrl->>DB: Check published Product & save ProductQuestion
  Ctrl-->>Notif: Notify product.seller asynchronously
  Ctrl-->>Shopper: 201 Created

  Seller->>Router: POST /products/:productId/questions/:questionId/answers
  Router->>Ctrl: answerQuestion()
  Ctrl->>DB: Check Seller/Admin role + Order.exists (Verified Buyer)
  Ctrl->>DB: Push embedded answer to question.answers
  Ctrl-->>Notif: Notify question author asynchronously
  Ctrl-->>Seller: 201 Created
```

---

## 3. Code Walkthrough

### Nested Routing ([src/routes/question.routes.js](../src/routes/question.routes.js))
- Mounted inside [product.routes.js](../src/routes/product.routes.js#L40) at `/:productId/questions` using `express.Router({ mergeParams: true })`, which exposes `:productId` to `req.params`.
- Public `GET /`, authenticated `POST /` (`askQuestionSchema`), `POST /:questionId/answers` (`answerQuestionSchema`), `POST /:questionId/helpful`, and `DELETE /:questionId`.

### Controller ([src/controllers/question.controller.js](../src/controllers/question.controller.js))
- **`getProductQuestions`** ([lines 26-46](../src/controllers/question.controller.js#L26-L46)): Paginates questions sorted by `helpfulCount` descending, then `createdAt` descending, populating question authors and answer authors (`name`, `avatar`, `role`).
- **`askQuestion`** ([lines 51-82](../src/controllers/question.controller.js#L51-L82)): Ensures target `Product` exists and `isPublished === true`, persists the question, and fires a non-blocking notification to `product.seller` (unless the seller asked on their own item).
- **`answerQuestion`** ([lines 87-135](../src/controllers/question.controller.js#L87-L135)):
  - Sets `isSellerAnswer: true` if caller is `admin`/`super-admin` or matches `product.seller`.
  - Runs `Order.exists({ user, 'items.product': productId, $or: [{ isPaid: true }, { orderStatus: 'delivered' }] })` to set `isVerifiedBuyer`.
  - Notifies `question.user` asynchronously.
- **`toggleHelpful`** ([lines 140-172](../src/controllers/question.controller.js#L140-L172)): Toggles `req.user._id` inside `helpfulVotes[]` and recomputes `helpfulCount`.
- **`deleteQuestion`** ([lines 177-200](../src/controllers/question.controller.js#L177-L200)): Enforces ownership (`question.user === req.user._id`) or `admin`/`super-admin`.

---

## 4. Data Model & Edge Cases

- **[src/models/ProductQuestion.js](../src/models/ProductQuestion.js)** stores `answers` as embedded subdocuments with `isSellerAnswer`, `isVerifiedBuyer`, and `helpfulVotes` user IDs.
- Notification failures are caught silently (`.catch(() => {})`) so posting a question or answer never fails if notification delivery glitches.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 06 - Products & Discovery](./06-products-discovery.md) | [Next: 08 - Reviews](./08-reviews.md)
