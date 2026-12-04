# 28. Regional Tax Rules (`/tax-rules`)

## 1. Core Concept & Problem Solved

E-commerce tax varies sharply by jurisdiction (e.g., US state sales tax like California `8.25%` vs national VAT like UK `20%` or India GST `18%`). Hardcoding a single flat tax constant breaks regional compliance.

`tax.service.js` implements a clean **3-tier hierarchical tax lookup**:
1. **Exact `(country, state)` match** (most specific — e.g., `US` + `CA`).
2. **Country-wide `(country, state: null)` fallback** (e.g., `GB` + `null`).
3. **Global default `TAX_RATE` fallback** when no regional rule is active.

---

## 2. Tax Precedence Resolution

```mermaid
flowchart TD
  Addr["Shipping Address { country, state }"] --> Upper["Normalize country & state to UPPERCASE"]
  Upper --> StateQ{"Active TaxRule for (country, state)?"}
  StateQ -->|Found| StateUse["Use state_rule.rate"]
  StateQ -->|Not found| CountryQ{"Active TaxRule for (country, state: null)?"}
  CountryQ -->|Found| CountryUse["Use country_rule.rate"]
  CountryQ -->|Not found| Default["Use global TAX_RATE constant ('Default Tax')"]
  StateUse --> Calc["taxAmount = round2(itemsPrice * rate)"]
  CountryUse --> Calc
  Default --> Calc
```

---

## 3. Code Walkthrough

### Routes ([src/routes/tax.routes.js](../src/routes/tax.routes.js))
- Public `POST /api/v1/tax-rules/preview` — allows cart/checkout UIs to preview exact regional tax before placing an order.
- Admin (`protect`, `authorize('admin', 'super-admin')`): `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id`.

### Service ([src/services/tax.service.js](../src/services/tax.service.js))
- **`resolveTaxRule(shippingAddress)`** ([lines 18-45](../src/services/tax.service.js#L18-L45)): Normalizes country and state codes uppercase, queries `TaxRule` with `isActive: true` in strict specificity order (`state_rule` -> `country_rule` -> `default`), and returns `{ rate, ruleName, source }`.
- **`calculateRegionalTax(itemsPrice, shippingAddress)`** ([lines 47-54](../src/services/tax.service.js#L47-L54)): Computes `taxAmount` rounded to 2 decimal places (`Math.round(... * 100) / 100`) and is called directly inside `orderService.calculateOrderTotalsWithTax` at checkout.

### Data Model
- **[src/models/TaxRule.js](../src/models/TaxRule.js)** enforces unique active `(country, state)` rules with `name`, `rate` (`0..1`), and `isActive`.

---

[Back to Main README](../README.md) | [LearnTopic Index](./README.md) | [Previous: 27 - Multi-Currency](./27-multi-currency.md) | [Next: 29 - Support Tickets & Disputes](./29-support-tickets.md)
