# 15. Notifications & Preferences (`/notifications`)

## 1. Core Concept & Problem Solved

Users expect instant notification badges in the browser/app without having to refresh, while retaining full control over which notification categories they receive:
- **User Preference Filtering**: Checks `user.notificationPreferences` (`inApp`, `orderUpdates`, `promotions`, `stockAlerts`) before creating in-app notifications (unless `force: true` for critical security/system alerts).
- **Persistent MongoDB History + Real-Time Socket.IO Push**: Saves the notification to MongoDB first, then pushes `notification:new` and updated `notification:count` to the user's personal Socket.IO room (`userId.toString()`).
- **Non-Fatal Real-Time Delivery**: If the user is offline or sockets are disconnected, delivery degrades gracefully and notifications load on next `GET /notifications`.

---

## 2. Notification Dispatch & Preference Gate

```mermaid
flowchart TD
  Trigger["Event / Service calls createNotification({ userId, type, title, ... })"] --> Force{"force === true?"}
  Force -->|No| Prefs["Load User.notificationPreferences + defaults"]
  Prefs --> Gate{"inApp && category flag enabled?"}
  Gate -->|No| Skip["Return null (opt-out respected)"]
  Gate -->|Yes| Save["Notification.create() in MongoDB"]
  Force -->|Yes| Save
  Save --> Socket{"Socket.IO connected?"}
  Socket -->|Yes| Emit["io.to(userId).emit('notification:new' & 'notification:count')"]
  Socket -->|No| Safe["Log warn only - DB record preserved"]
```

---

## 3. Code Walkthrough

### Routes ([src/routes/notification.routes.js](../src/routes/notification.routes.js))
- Authenticated (`router.use(protect)`).
- Static paths `/preferences`, `/unread-count`, and `/read-all` are declared before `/:id/read` and `/:id`.
- Supports listing with filters (`?unreadOnly=true`, `?type=...`), deleting single notifications, clearing all read notifications (`DELETE /`), and updating preference booleans (`PATCH /preferences`).

### Service ([src/services/notification.service.js](../src/services/notification.service.js))
- **`TYPE_TO_PREF_KEY`** ([lines 24-28](../src/services/notification.service.js#L24-L28)): Maps `order -> orderUpdates`, `promo -> promotions`, `stock -> stockAlerts`.
- **`createNotification`** ([lines 64-121](../src/services/notification.service.js#L64-L121)):
  1. Checks `notificationPreferences` against `DEFAULT_PREFERENCES` (unless `force: true`).
  2. Persists `Notification`.
  3. Lazy-loads `getIO()` (avoiding circular startup dependencies with `sockets/index.js`) and emits `notification:new` + updated unread count to `io.to(userId.toString())`.
- **`markAsRead` & `deleteNotification`**: Always filter by `{ _id: notificationId, user: userId }` so users can never mark or delete another user's notification.
- **`updatePreferences`** ([lines 286-317](../src/services/notification.service.js#L286-L317)): Uses dot-notation `$set: { 'notificationPreferences.<key>': Boolean(...) }` and invalidates Redis `user:${userId}` cache so subsequent `protect` middleware loads fresh flags.

---

## 4. Data Model

- **[src/models/Notification.js](../src/models/Notification.js)** provides static helpers `getUnreadCount(userId)` and `markAllAsRead(userId)` and indexes `{ user: 1, isRead: 1, createdAt: -1 }`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 14 - Returns & Refunds (RMA)](./14-returns-rma.md) | [Next: 16 - Store Credit / Wallet](./16-wallet-store-credit.md)
