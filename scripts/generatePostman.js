const fs = require('fs');
const path = require('path');

const collection = {
  info: {
    name: "E-Commerce Backend API",
    _postman_id: "ecom-api-collection-v1",
    description: "Complete Postman collection for all routes in the E-Commerce Backend including Auth, MFA, Products, Categories, Cart, Orders, Payments, Reviews, Wishlist, Users, and Analytics.",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  auth: {
    type: "bearer",
    bearer: [
      {
        key: "token",
        value: "{{accessToken}}",
        type: "string"
      }
    ]
  },
  variable: [
    { key: "baseUrl", value: "http://localhost:5000/api/v1", type: "string" }
  ],
  item: [
    // 1. Health
    {
      name: "00. System & Health",
      item: [
        {
          name: "Liveness Probe (Health)",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/health", host: ["{{baseUrl}}"], path: ["health"] }
          }
        },
        {
          name: "Deep Health Check (DB + Redis)",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/health/deep", host: ["{{baseUrl}}"], path: ["health", "deep"] }
          }
        }
      ]
    },
    // 2. Auth
    {
      name: "01. Auth",
      item: [
        {
          name: "Register User",
          request: {
            auth: { type: "noauth" },
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                name: "John Doe",
                email: "john@example.com",
                password: "SecurePassword123!",
                confirmPassword: "SecurePassword123!"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/auth/register", host: ["{{baseUrl}}"], path: ["auth", "register"] }
          }
        },
        {
          name: "Login",
          event: [
            {
              listen: "test",
              script: {
                exec: [
                  "const res = pm.response.json();",
                  "if (res.accessToken) {",
                  "    pm.environment.set('accessToken', res.accessToken);",
                  "    console.log('Saved accessToken to environment');",
                  "}",
                  "if (res.mfaToken) {",
                  "    pm.environment.set('mfaToken', res.mfaToken);",
                  "    console.log('Saved mfaToken to environment');",
                  "}"
                ],
                type: "text/javascript"
              }
            }
          ],
          request: {
            auth: { type: "noauth" },
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                email: "admin@yourstore.com",
                password: "AdminSecurePassword123!"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/auth/login", host: ["{{baseUrl}}"], path: ["auth", "login"] }
          }
        },
        {
          name: "Refresh Token",
          event: [
            {
              listen: "test",
              script: {
                exec: [
                  "const res = pm.response.json();",
                  "if (res.accessToken) {",
                  "    pm.environment.set('accessToken', res.accessToken);",
                  "}"
                ],
                type: "text/javascript"
              }
            }
          ],
          request: {
            auth: { type: "noauth" },
            method: "POST",
            header: [],
            url: { raw: "{{baseUrl}}/auth/refresh-token", host: ["{{baseUrl}}"], path: ["auth", "refresh-token"] }
          }
        },
        {
          name: "Forgot Password",
          request: {
            auth: { type: "noauth" },
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                email: "john@example.com"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/auth/forgot-password", host: ["{{baseUrl}}"], path: ["auth", "forgot-password"] }
          }
        },
        {
          name: "Reset Password",
          request: {
            auth: { type: "noauth" },
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                password: "NewSecurePassword123!",
                confirmPassword: "NewSecurePassword123!"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/auth/reset-password/{{resetToken}}", host: ["{{baseUrl}}"], path: ["auth", "reset-password", "{{resetToken}}"] }
          }
        },
        {
          name: "Verify Email",
          request: {
            auth: { type: "noauth" },
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/auth/verify-email/{{emailVerifyToken}}", host: ["{{baseUrl}}"], path: ["auth", "verify-email", "{{emailVerifyToken}}"] }
          }
        },
        {
          name: "Logout",
          request: {
            method: "POST",
            header: [],
            url: { raw: "{{baseUrl}}/auth/logout", host: ["{{baseUrl}}"], path: ["auth", "logout"] }
          }
        },
        {
          name: "Get Active Sessions",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/auth/sessions", host: ["{{baseUrl}}"], path: ["auth", "sessions"] }
          }
        },
        {
          name: "Revoke Specific Session",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/auth/sessions/{{sessionId}}", host: ["{{baseUrl}}"], path: ["auth", "sessions", "{{sessionId}}"] }
          }
        },
        {
          name: "Revoke Other Sessions (Keep Current)",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/auth/sessions?keepCurrent=true", host: ["{{baseUrl}}"], path: ["auth", "sessions"], query: [{ key: "keepCurrent", value: "true" }] }
          }
        },
        {
          name: "Revoke All Sessions",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/auth/sessions", host: ["{{baseUrl}}"], path: ["auth", "sessions"] }
          }
        }
      ]
    },
    // 3. MFA
    {
      name: "02. MFA (Two-Factor Auth)",
      item: [
        {
          name: "Get MFA Status",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/mfa/status", host: ["{{baseUrl}}"], path: ["mfa", "status"] }
          }
        },
        {
          name: "Step 1: Start MFA Setup (Get QR Code)",
          request: {
            method: "POST",
            header: [],
            url: { raw: "{{baseUrl}}/mfa/setup", host: ["{{baseUrl}}"], path: ["mfa", "setup"] }
          }
        },
        {
          name: "Step 2: Confirm First TOTP (Enable MFA)",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                totpCode: "123456"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/mfa/verify-setup", host: ["{{baseUrl}}"], path: ["mfa", "verify-setup"] }
          }
        },
        {
          name: "Login Step 2: Verify TOTP or Backup Code",
          event: [
            {
              listen: "test",
              script: {
                exec: [
                  "const res = pm.response.json();",
                  "if (res.data && res.data.accessToken) {",
                  "    pm.environment.set('accessToken', res.data.accessToken);",
                  "    console.log('Saved final accessToken');",
                  "}"
                ],
                type: "text/javascript"
              }
            }
          ],
          request: {
            auth: { type: "noauth" },
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                mfaToken: "{{mfaToken}}",
                totpCode: "123456"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/mfa/verify", host: ["{{baseUrl}}"], path: ["mfa", "verify"] }
          }
        },
        {
          name: "Regenerate Backup Codes",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                totpCode: "123456"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/mfa/backup-codes", host: ["{{baseUrl}}"], path: ["mfa", "backup-codes"] }
          }
        },
        {
          name: "Disable MFA",
          request: {
            method: "DELETE",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                password: "AdminSecurePassword123!",
                totpCode: "123456"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/mfa/disable", host: ["{{baseUrl}}"], path: ["mfa", "disable"] }
          }
        }
      ]
    },
    // 3. API Keys
    {
      name: "02b. API Keys",
      item: [
        {
          name: "Get My API Keys",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/api-keys", host: ["{{baseUrl}}"], path: ["api-keys"] }
          }
        },
        {
          name: "Create API Key",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                name: "Integration Service Key",
                permissions: ["read:products", "read:orders", "write:orders"],
                allowedIps: [],
                expiresInDays: 90,
                env: "live"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/api-keys", host: ["{{baseUrl}}"], path: ["api-keys"] }
          }
        },
        {
          name: "Rotate API Key",
          request: {
            method: "POST",
            header: [],
            url: { raw: "{{baseUrl}}/api-keys/{{apiKeyId}}/rotate", host: ["{{baseUrl}}"], path: ["api-keys", "{{apiKeyId}}", "rotate"] }
          }
        },
        {
          name: "Revoke API Key",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/api-keys/{{apiKeyId}}", host: ["{{baseUrl}}"], path: ["api-keys", "{{apiKeyId}}"] }
          }
        }
      ]
    },
    // 4. Users
    {
      name: "03. Users & Profile",
      item: [
        {
          name: "Get My Profile (me)",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/users/me", host: ["{{baseUrl}}"], path: ["users", "me"] }
          }
        },
        {
          name: "Update My Profile",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                name: "John Updated",
                phone: "+1234567890"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/users/me", host: ["{{baseUrl}}"], path: ["users", "me"] }
          }
        },
        {
          name: "Change Password",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                currentPassword: "SecurePassword123!",
                newPassword: "NewSecurePassword456!",
                confirmPassword: "NewSecurePassword456!"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/users/me/password", host: ["{{baseUrl}}"], path: ["users", "me", "password"] }
          }
        },
        {
          name: "Add Delivery Address",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                street: "123 Main St",
                city: "New York",
                state: "NY",
                zip: "10001",
                country: "USA",
                phone: "+1234567890",
                label: "Home",
                isDefault: true
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/users/me/addresses", host: ["{{baseUrl}}"], path: ["users", "me", "addresses"] }
          }
        },
        {
          name: "Update Address",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                street: "456 Broadway Ave",
                isDefault: true
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/users/me/addresses/{{addressId}}", host: ["{{baseUrl}}"], path: ["users", "me", "addresses", "{{addressId}}"] }
          }
        },
        {
          name: "Set Default Address",
          request: {
            method: "PATCH",
            header: [],
            url: { raw: "{{baseUrl}}/users/me/addresses/{{addressId}}/default", host: ["{{baseUrl}}"], path: ["users", "me", "addresses", "{{addressId}}", "default"] }
          }
        },
        {
          name: "Delete Address",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/users/me/addresses/{{addressId}}", host: ["{{baseUrl}}"], path: ["users", "me", "addresses", "{{addressId}}"] }
          }
        },
        {
          name: "Get My Notifications",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/users/me/notifications", host: ["{{baseUrl}}"], path: ["users", "me", "notifications"] }
          }
        },
        {
          name: "Mark All Notifications Read",
          request: {
            method: "PATCH",
            header: [],
            url: { raw: "{{baseUrl}}/users/me/notifications/read-all", host: ["{{baseUrl}}"], path: ["users", "me", "notifications", "read-all"] }
          }
        },
        {
          name: "Delete My Account (Soft delete)",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/users/me", host: ["{{baseUrl}}"], path: ["users", "me"] }
          }
        },
        {
          name: "Admin: Get All Users",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/users?page=1&limit=10", host: ["{{baseUrl}}"], path: ["users"], query: [{ key: "page", value: "1" }, { key: "limit", value: "10" }] }
          }
        },
        {
          name: "Admin: Get User by ID",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/users/{{userId}}", host: ["{{baseUrl}}"], path: ["users", "{{userId}}"] }
          }
        },
        {
          name: "Admin: Update User (Role/Active)",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                role: "seller",
                isActive: true
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/users/{{userId}}", host: ["{{baseUrl}}"], path: ["users", "{{userId}}"] }
          }
        },
        {
          name: "Admin: Delete User",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/users/{{userId}}", host: ["{{baseUrl}}"], path: ["users", "{{userId}}"] }
          }
        }
      ]
    },
    // 5. Products
    {
      name: "04. Products",
      item: [
        {
          name: "Get All Products (Public, Cached)",
          request: {
            auth: { type: "noauth" },
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/products?page=1&limit=12&sort=-createdAt", host: ["{{baseUrl}}"], path: ["products"], query: [{ key: "page", value: "1" }, { key: "limit", value: "12" }, { key: "sort", value: "-createdAt" }] }
          }
        },
        {
          name: "Get Featured Products (Public, Cached)",
          request: {
            auth: { type: "noauth" },
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/products/featured", host: ["{{baseUrl}}"], path: ["products", "featured"] }
          }
        },
        {
          name: "Get Product by ID / Slug",
          request: {
            auth: { type: "noauth" },
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/products/{{productId}}", host: ["{{baseUrl}}"], path: ["products", "{{productId}}"] }
          }
        },
        {
          name: "Get Related Products",
          request: {
            auth: { type: "noauth" },
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/products/{{productId}}/related", host: ["{{baseUrl}}"], path: ["products", "{{productId}}", "related"] }
          }
        },
        {
          name: "Create Product (Admin/Seller)",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                name: "Wireless Noise Cancelling Headphones",
                description: "Premium headphones with adaptive noise cancelling and 30-hour battery life.",
                shortDesc: "Premium noise cancelling headphones",
                price: 199.99,
                comparePrice: 249.99,
                category: "{{categoryId}}",
                stock: 50,
                brand: "AudioPro",
                sku: "AP-NC-001",
                isFeatured: true,
                isPublished: true
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/products", host: ["{{baseUrl}}"], path: ["products"] }
          }
        },
        {
          name: "Update Product (Admin/Seller)",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                price: 179.99,
                stock: 45
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/products/{{productId}}", host: ["{{baseUrl}}"], path: ["products", "{{productId}}"] }
          }
        },
        {
          name: "Delete Product (Admin Only)",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/products/{{productId}}", host: ["{{baseUrl}}"], path: ["products", "{{productId}}"] }
          }
        }
      ]
    },
    // 6. Categories
    {
      name: "05. Categories",
      item: [
        {
          name: "Get All Categories (Tree / Flat)",
          request: {
            auth: { type: "noauth" },
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/categories?format=tree", host: ["{{baseUrl}}"], path: ["categories"], query: [{ key: "format", value: "tree" }] }
          }
        },
        {
          name: "Get Category by ID or Slug",
          request: {
            auth: { type: "noauth" },
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/categories/{{categoryId}}", host: ["{{baseUrl}}"], path: ["categories", "{{categoryId}}"] }
          }
        },
        {
          name: "Create Category (Admin)",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                name: "Electronics",
                description: "Gadgets, audio, and personal devices"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/categories", host: ["{{baseUrl}}"], path: ["categories"] }
          }
        },
        {
          name: "Update Category (Admin)",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                description: "Updated category description"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/categories/{{categoryId}}", host: ["{{baseUrl}}"], path: ["categories", "{{categoryId}}"] }
          }
        },
        {
          name: "Delete Category (Admin)",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/categories/{{categoryId}}", host: ["{{baseUrl}}"], path: ["categories", "{{categoryId}}"] }
          }
        }
      ]
    },
    // 7. Cart
    {
      name: "06. Cart",
      item: [
        {
          name: "Get Cart",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/cart", host: ["{{baseUrl}}"], path: ["cart"] }
          }
        },
        {
          name: "Add Item to Cart",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                productId: "{{productId}}",
                quantity: 1
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/cart/items", host: ["{{baseUrl}}"], path: ["cart", "items"] }
          }
        },
        {
          name: "Update Item Quantity",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                quantity: 2
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/cart/items/{{productId}}", host: ["{{baseUrl}}"], path: ["cart", "items", "{{productId}}"] }
          }
        },
        {
          name: "Remove Item from Cart",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/cart/items/{{productId}}", host: ["{{baseUrl}}"], path: ["cart", "items", "{{productId}}"] }
          }
        },
        {
          name: "Clear Cart",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/cart", host: ["{{baseUrl}}"], path: ["cart"] }
          }
        },
        {
          name: "Apply Coupon to Cart",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                code: "SAVE20"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/cart/coupon", host: ["{{baseUrl}}"], path: ["cart", "coupon"] }
          }
        },
        {
          name: "Remove Coupon from Cart",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/cart/coupon", host: ["{{baseUrl}}"], path: ["cart", "coupon"] }
          }
        }
      ]
    },
    // 8. Orders
    {
      name: "07. Orders",
      item: [
        {
          name: "Create Order (Checkout)",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                shippingAddress: {
                  street: "123 Main St",
                  city: "New York",
                  state: "NY",
                  zip: "10001",
                  country: "USA",
                  phone: "+1234567890"
                },
                paymentMethod: "card",
                notes: "Please leave at front door"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/orders", host: ["{{baseUrl}}"], path: ["orders"] }
          }
        },
        {
          name: "Get My Orders",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/orders/my-orders?page=1&limit=10", host: ["{{baseUrl}}"], path: ["orders", "my-orders"], query: [{ key: "page", value: "1" }, { key: "limit", value: "10" }] }
          }
        },
        {
          name: "Get Order by ID",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/orders/{{orderId}}", host: ["{{baseUrl}}"], path: ["orders", "{{orderId}}"] }
          }
        },
        {
          name: "Cancel Order (User)",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                reason: "Changed mind before shipment"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/orders/{{orderId}}/cancel", host: ["{{baseUrl}}"], path: ["orders", "{{orderId}}", "cancel"] }
          }
        },
        {
          name: "Admin: Get All Orders",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/orders/admin/all?page=1&limit=20&status=pending", host: ["{{baseUrl}}"], path: ["orders", "admin", "all"], query: [{ key: "page", value: "1" }, { key: "limit", value: "20" }, { key: "status", value: "pending" }] }
          }
        },
        {
          name: "Admin: Update Order Status",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                status: "shipped"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/orders/admin/{{orderId}}/status", host: ["{{baseUrl}}"], path: ["orders", "admin", "{{orderId}}", "status"] }
          }
        },
        {
          name: "Admin: Set Tracking Number",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                trackingNumber: "TRK-987654321US"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/orders/admin/{{orderId}}/tracking", host: ["{{baseUrl}}"], path: ["orders", "admin", "{{orderId}}", "tracking"] }
          }
        }
      ]
    },
    // 9. Payments
    {
      name: "08. Payments (Stripe)",
      item: [
        {
          name: "Create Stripe PaymentIntent",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                orderId: "{{orderId}}"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/payments/create-intent", host: ["{{baseUrl}}"], path: ["payments", "create-intent"] }
          }
        },
        {
          name: "Admin: Manual Refund",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                amount: 50.00,
                reason: "Customer dispute resolved"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/payments/refund/{{orderId}}", host: ["{{baseUrl}}"], path: ["payments", "refund", "{{orderId}}"] }
          }
        },
        {
          name: "Stripe Webhook (Mock Call)",
          request: {
            auth: { type: "noauth" },
            method: "POST",
            header: [{ key: "stripe-signature", value: "{{stripeSignature}}" }],
            body: {
              mode: "raw",
              raw: "{ \"type\": \"payment_intent.succeeded\" }"
            },
            url: { raw: "{{baseUrl}}/payments/webhook", host: ["{{baseUrl}}"], path: ["payments", "webhook"] }
          }
        }
      ]
    },
    // 10. Reviews
    {
      name: "09. Reviews",
      item: [
        {
          name: "Get Product Reviews",
          request: {
            auth: { type: "noauth" },
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/products/{{productId}}/reviews?page=1&limit=10&sort=newest", host: ["{{baseUrl}}"], path: ["products", "{{productId}}", "reviews"], query: [{ key: "page", value: "1" }, { key: "limit", value: "10" }, { key: "sort", value: "newest" }] }
          }
        },
        {
          name: "Create Review",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                rating: 5,
                title: "Incredible quality!",
                comment: "Battery lasts forever and sound is crisp. Highly recommended."
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/products/{{productId}}/reviews", host: ["{{baseUrl}}"], path: ["products", "{{productId}}", "reviews"] }
          }
        },
        {
          name: "Update Review",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                rating: 4,
                comment: "Updated review: Still great after 3 months."
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/reviews/{{reviewId}}", host: ["{{baseUrl}}"], path: ["reviews", "{{reviewId}}"] }
          }
        },
        {
          name: "Toggle Like on Review",
          request: {
            method: "POST",
            header: [],
            url: { raw: "{{baseUrl}}/reviews/{{reviewId}}/like", host: ["{{baseUrl}}"], path: ["reviews", "{{reviewId}}", "like"] }
          }
        },
        {
          name: "Delete Review",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/reviews/{{reviewId}}", host: ["{{baseUrl}}"], path: ["reviews", "{{reviewId}}"] }
          }
        }
      ]
    },
    // 11. Wishlist
    {
      name: "10. Wishlist",
      item: [
        {
          name: "Get My Wishlist",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/wishlist", host: ["{{baseUrl}}"], path: ["wishlist"] }
          }
        },
        {
          name: "Add Product to Wishlist",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                productId: "{{productId}}"
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/wishlist", host: ["{{baseUrl}}"], path: ["wishlist"] }
          }
        },
        {
          name: "Remove from Wishlist",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/wishlist/{{productId}}", host: ["{{baseUrl}}"], path: ["wishlist", "{{productId}}"] }
          }
        },
        {
          name: "Move Wishlist Item to Cart",
          request: {
            method: "POST",
            header: [],
            url: { raw: "{{baseUrl}}/wishlist/{{productId}}/move-to-cart", host: ["{{baseUrl}}"], path: ["wishlist", "{{productId}}", "move-to-cart"] }
          }
        }
      ]
    },
    // 12. Coupons
    {
      name: "11. Coupons",
      item: [
        {
          name: "Validate Coupon (User)",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                code: "SUMMER20",
                orderAmount: 150.00
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/coupons/validate", host: ["{{baseUrl}}"], path: ["coupons", "validate"] }
          }
        },
        {
          name: "Admin: Get Coupon Stats",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/coupons/stats", host: ["{{baseUrl}}"], path: ["coupons", "stats"] }
          }
        },
        {
          name: "Admin: Get All Coupons",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/coupons?page=1&limit=20", host: ["{{baseUrl}}"], path: ["coupons"], query: [{ key: "page", value: "1" }, { key: "limit", value: "20" }] }
          }
        },
        {
          name: "Admin: Create Coupon",
          request: {
            method: "POST",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                code: "SUMMER20",
                type: "percentage",
                discountValue: 20,
                minPurchaseAmount: 50,
                maxDiscountAmount: 100,
                usageLimit: 500,
                startDate: "2026-06-01T00:00:00.000Z",
                expiryDate: "2026-09-01T23:59:59.000Z",
                isActive: true
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/coupons", host: ["{{baseUrl}}"], path: ["coupons"] }
          }
        },
        {
          name: "Admin: Get Coupon by ID",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/coupons/{{couponId}}", host: ["{{baseUrl}}"], path: ["coupons", "{{couponId}}"] }
          }
        },
        {
          name: "Admin: Update Coupon",
          request: {
            method: "PATCH",
            header: [{ key: "Content-Type", value: "application/json" }],
            body: {
              mode: "raw",
              raw: JSON.stringify({
                isActive: false
              }, null, 2)
            },
            url: { raw: "{{baseUrl}}/coupons/{{couponId}}", host: ["{{baseUrl}}"], path: ["coupons", "{{couponId}}"] }
          }
        },
        {
          name: "Admin: Delete Coupon",
          request: {
            method: "DELETE",
            header: [],
            url: { raw: "{{baseUrl}}/coupons/{{couponId}}", host: ["{{baseUrl}}"], path: ["coupons", "{{couponId}}"] }
          }
        }
      ]
    },
    // 13. Analytics
    {
      name: "12. Analytics (Admin Only)",
      item: [
        {
          name: "Get Dashboard KPI Stats",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/analytics/dashboard", host: ["{{baseUrl}}"], path: ["analytics", "dashboard"] }
          }
        },
        {
          name: "Get Revenue Chart Data",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/analytics/revenue?period=daily", host: ["{{baseUrl}}"], path: ["analytics", "revenue"], query: [{ key: "period", value: "daily" }] }
          }
        },
        {
          name: "Get Top Selling Products",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/analytics/top-products?limit=10", host: ["{{baseUrl}}"], path: ["analytics", "top-products"], query: [{ key: "limit", value: "10" }] }
          }
        },
        {
          name: "Get Top Categories",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/analytics/top-categories", host: ["{{baseUrl}}"], path: ["analytics", "top-categories"] }
          }
        },
        {
          name: "Get User Growth Stats",
          request: {
            method: "GET",
            header: [],
            url: { raw: "{{baseUrl}}/analytics/user-growth", host: ["{{baseUrl}}"], path: ["analytics", "user-growth"] }
          }
        }
      ]
    }
  ]
};

const environment = {
  id: "ecom-api-env-v1",
  name: "E-Commerce Local Environment",
  values: [
    { key: "baseUrl", value: "http://localhost:5000/api/v1", enabled: true },
    { key: "accessToken", value: "", enabled: true },
    { key: "mfaToken", value: "", enabled: true },
    { key: "productId", value: "64a000000000000000000001", enabled: true },
    { key: "categoryId", value: "64a000000000000000000002", enabled: true },
    { key: "orderId", value: "64a000000000000000000003", enabled: true },
    { key: "reviewId", value: "64a000000000000000000004", enabled: true },
    { key: "couponId", value: "64a000000000000000000005", enabled: true },
    { key: "userId", value: "64a000000000000000000006", enabled: true },
    { key: "addressId", value: "64a000000000000000000007", enabled: true },
    { key: "resetToken", value: "", enabled: true },
    { key: "emailVerifyToken", value: "", enabled: true }
  ],
  _postman_variable_scope: "environment"
};

const outputDir = path.join(__dirname, '..', 'postman');
fs.writeFileSync(
  path.join(outputDir, 'ecommerce-backend.postman_collection.json'),
  JSON.stringify(collection, null, 2)
);

fs.writeFileSync(
  path.join(outputDir, 'ecommerce-backend.postman_environment.json'),
  JSON.stringify(environment, null, 2)
);

console.log('Postman files generated successfully!');
