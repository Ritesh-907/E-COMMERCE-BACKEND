# 29. Support Tickets & Disputes (`/tickets`)

## 1. Core Concept & Problem Solved

Customers need a structured helpdesk thread linked to specific orders or billing issues without exposing tickets to unauthorized users:
- **Order-Scoped Ownership Verification**: If a ticket references an `orderId`, `createTicket` checks that the order exists and belongs to the caller (unless admin).
- **Automatic Status Ping-Pong**: When an admin replies, status automatically flips to `waiting_customer`; when the customer replies back, it flips back to `open`.
- **Closed-Thread Locking & Resolution Tracking**: Rejects replies once a ticket is `closed`, records `resolvedAt`, and sends real-time notifications when support responds or updates status.

---

## 2. Ticket Conversation & Status Flow

```mermaid
flowchart TD
  Open["POST /tickets { orderId?, category, priority, subject, message }"] --> OwnOrder{"If orderId: belongs to user?"}
  OwnOrder -->|Yes| Create["Create SupportTicket (initial message + ticketNumber)"]
  Create --> Reply["POST /tickets/:id/messages"]
  Reply --> Closed{"status === 'closed'?"}
  Closed -->|Yes| Reject["400 Cannot reply to closed ticket"]
  Closed -->|No| Role{"Responder Role?"}
  Role -->|Admin| WaitCust["status = 'waiting_customer' + notify customer"]
  Role -->|Customer| Reopen["If waiting_customer -> status = 'open'"]
```

---

## 3. Code Walkthrough

### Routes & Controller ([src/routes/ticket.routes.js](../src/routes/ticket.routes.js), [src/controllers/ticket.controller.js](../src/controllers/ticket.controller.js))
- All routes require `protect` and Joi validation (`createTicketSchema`, `replyTicketSchema`, `updateTicketStatusSchema`).
- **`getTickets`** ([lines 52-73](../src/controllers/ticket.controller.js#L52-L73)): Admins see all tickets (filterable by `status`, `priority`, `category`); customers see only `{ user: req.user._id }`.
- **`replyToTicket`** ([lines 96-142](../src/controllers/ticket.controller.js#L96-L142)): Authorizes only ticket owner or admin, appends `{ sender, senderRole, message }` to `ticket.messages[]`, updates status state (`waiting_customer` vs `open`), and notifies the customer on admin replies.
- **`updateTicketStatus`** ([lines 144-186](../src/controllers/ticket.controller.js#L144-L186)): Customers may only close their own ticket (`status === 'closed'`); admins can update `status`, `priority`, `assignedTo`, and `resolutionNote`, auto-stamping `resolvedAt`.

### Data Model
- **[src/models/SupportTicket.js](../src/models/SupportTicket.js)** auto-generates `ticketNumber` and embeds `messages[]` subdocuments.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 28 - Regional Tax Rules](./28-regional-tax-rules.md) | [Next: 30 - Outbound Webhooks](./30-outbound-webhooks.md)
