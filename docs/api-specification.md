# Inventory Management System
## API Specification Document

**Version:** 1.0  
**Status:** Draft  
**API Prefix:** `/api/v1`  
**Architecture:** REST API  
**Data Format:** JSON

---

# 1. API Overview

## 1.1 Purpose

This document defines the REST API contract for the Inventory Management System.

It describes:

- API endpoints.
- HTTP methods.
- Request parameters.
- Request bodies.
- Response formats.
- Authentication requirements.
- Authorization requirements.
- Validation rules.
- Error handling.
- Pagination and filtering.

The API is consumed by the React frontend and implemented by the Express backend.

## 1.2 Base URL

Development:

`http://localhost:5000/api/v1`

Production:

`https://your-domain.com/api/v1`

## 1.3 General Conventions

- All request and response bodies use JSON unless otherwise specified.
- All timestamps use ISO 8601 format in UTC.
- All identifiers use UUID.
- Monetary values are represented as decimal strings in JSON to preserve precision.
- Quantities are positive integers in stock operation requests.
- API endpoints must validate all incoming data.
- Protected endpoints require authentication.
- Role-based authorization is enforced by the backend.

## 1.4 HTTP Methods

| Method | Purpose |
|---|---|
| GET | Retrieve resources |
| POST | Create resources or execute operations |
| PATCH | Partially update resources |
| DELETE | Delete or soft-delete resources |

---

# 2. Standard Response Format

## 2.1 Success Response

```json
{
  "success": true,
  "data": {}
}
```

## 2.2 Paginated Response

```json
{
  "success": true,
  "data": {
    "items": [],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalItems": 100,
      "totalPages": 5
    }
  }
}
```

## 2.3 Error Response

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data.",
    "details": []
  }
}
```

The `details` field is optional and may contain field-specific validation errors, each in this shape:

```json
{
  "field": "quantity",
  "message": "Description of the problem."
}
```

`field` is the dot-separated path of the invalid value. It is an empty string when the error concerns the input as a whole.

## 2.4 Common Error Codes

| Code | HTTP Status | Description |
|---|---:|---|
| VALIDATION_ERROR | 400 | Invalid request data |
| VALIDATION_ERROR | 413 | Request body is too large |
| VALIDATION_ERROR | 415 | Unsupported content type, charset or content encoding |
| UNAUTHORIZED | 401 | Authentication required or invalid |
| FORBIDDEN | 403 | Insufficient permissions |
| RESOURCE_NOT_FOUND | 404 | Resource does not exist |
| DUPLICATE_RESOURCE | 409 | Unique constraint conflict; `details` names the conflicting field |
| INSUFFICIENT_STOCK | 409 | Not enough inventory |
| INVALID_OPERATION | 409 | Operation violates business rules |
| RESOURCE_IN_USE | 409 | Resource cannot be deleted while referenced |
| ACCOUNT_INACTIVE | 403 | User account is inactive |
| TOO_MANY_REQUESTS | 429 | Rate limit exceeded |
| INTERNAL_SERVER_ERROR | 500 | Unexpected server error |

Request body rules:

- A request with a body must declare `Content-Type: application/json`; otherwise the API returns `415`.
- The charset, if given, must be a name starting with `utf-`, such as `utf-8`; otherwise the API returns `415`.
- The body is limited to 100 KB, measured after decompression; a larger body returns `413`.
- `Content-Encoding` may be `gzip`, `deflate`, `br`, or `zstd` where the server's Node.js version supports it; other encodings return `415`.
- Malformed JSON or a corrupt compressed body returns `400`.

These responses use the standard error format with the code `VALIDATION_ERROR`.

## 2.5 Multilingual Fields

Products and categories have names and descriptions in English, Armenian and Russian.

| Field | Language | Required |
|---|---|---|
| `name` | English | Yes |
| `nameHy` | Armenian | No |
| `nameRu` | Russian | No |
| `description` | English | No |
| `descriptionHy` | Armenian | No |
| `descriptionRu` | Russian | No |

- Responses always contain all translations of the names and descriptions they show; a missing one is `null`. The API applies no fallback to returned values. The client chooses the value to display.
- Where a response refers to a product or category by name, it includes `name`, `nameHy` and `nameRu`. Inventory balances use `productName`, `productNameHy` and `productNameRu`.
- A translated field has the same length and character rules as the English one.
- In a create request, an omitted optional field, `null` or a blank string stores none.
- In an update request, an omitted field is unchanged, and `null` or a blank string removes an optional value. The English name cannot be removed.
- Category names are unique ignoring letter case in each displayed language (6.0). Product names need not be unique.
- Name search matches all three languages, whatever language the client displays.

Lists sorted by product name accept a `lang` query parameter:

| Parameter | Type | Required | Description |
|---|---|---|---|
| lang | `en`, `hy` or `ru` | No | Language whose displayed names determine the order, default `en` |

The displayed name is the translation for `lang`, or the English name when there is none. `lang` changes only the order, not the returned fields or the search results. Any other value returns `400 VALIDATION_ERROR`. It applies to `GET /products`, `GET /dashboard/low-stock`, `GET /dashboard/out-of-stock` and `GET /stock/balances`.

---

# 3. Authentication

Authentication uses short-lived JWT access tokens and refresh tokens stored in HttpOnly cookies.

## 3.0 Common Authentication Rules

**Access token:** JWT signed with HS256, sent as `Authorization: Bearer <token>`. It carries only the user ID and standard claims. Every protected request reloads the user from the database: a missing or invalid token returns `401 UNAUTHORIZED`, an inactive user `403 ACCOUNT_INACTIVE`.

**Refresh token:** 256-bit random value; only its SHA-256 hash is stored. It is sent in the `refreshToken` cookie with `HttpOnly`, `SameSite=Strict`, `Path=/api/v1/auth` and, in production, `Secure`. Because of `SameSite=Strict`, the client and the API must be served from the same site.

**CSRF protection:** `/auth/refresh` and `/auth/logout` require an `Origin` header equal to the configured client origin (`CLIENT_URL`), otherwise they return `403 FORBIDDEN`. Non-browser clients must send it too.

**Rate limiting:** per IP address (IPv6: per /64 network) and per `RATE_LIMIT_WINDOW_MS`, `/auth/login` allows `LOGIN_RATE_LIMIT_MAX_REQUESTS` failed attempts and `/auth/refresh` allows `RATE_LIMIT_MAX_REQUESTS` requests. Excess requests return `429 TOO_MANY_REQUESTS`. Requests rejected for their origin or invalid body are not counted. Behind a reverse proxy, `TRUST_PROXY_HOPS` must be set to the number of proxies.

Responses under `/auth` are sent with `Cache-Control: no-store`.

## 3.1 POST /auth/login

Authenticates a user.

**Access:** Public

Request:

```json
{
  "email": "admin@example.com",
  "password": "Password123!"
}
```

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "firstName": "Admin",
      "lastName": "User",
      "email": "admin@example.com",
      "role": "ADMIN",
      "status": "ACTIVE"
    },
    "accessToken": "jwt-access-token"
  }
}
```

The server must set the refresh token using an HttpOnly cookie.

Rules:

- Email and password are required.
- Inactive users cannot log in.
- Invalid credentials return `401 UNAUTHORIZED`.
- An inactive user with a correct password receives `403 ACCOUNT_INACTIVE`.
- Emails are trimmed and lower-cased before lookup, so they must be stored in lower case.
- Passwords longer than 72 bytes (the bcrypt limit) and unknown fields return `400 VALIDATION_ERROR`.
- Password hashes must never be returned.

## 3.2 POST /auth/refresh

Generates a new access token and rotates the refresh token.

**Access:** Refresh token cookie required.

Request body: None.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "accessToken": "new-jwt-access-token"
  }
}
```

The server must:

- Validate the refresh token.
- Check its expiration and revocation status.
- Verify the associated user is ACTIVE.
- Revoke the previous refresh token.
- Create a replacement refresh token.
- Set the replacement token in the HttpOnly cookie.

Invalid, expired or revoked refresh tokens return `401 UNAUTHORIZED`.

Presenting a revoked token again (including one already rotated) is treated as theft: all of the user's refresh sessions are revoked. Clients must therefore never send two refresh requests with the same cookie concurrently, for example from two browser tabs.

If the user is inactive, all their sessions are revoked and the response is `403 ACCOUNT_INACTIVE`. Both failures clear the cookie.

## 3.3 POST /auth/logout

Logs out the current user.

**Access:** Authenticated

Request body: None.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "message": "Logged out successfully."
  }
}
```

The server must revoke the current refresh session and clear the refresh token cookie.

A request without the cookie succeeds. The cookie is left in place, not cleared, when it belongs to another user (who can have signed in on the same browser while the logout was on its way), and no clearing cookie is sent when the request had none. Neither case revokes anything. If the cookie holds an unexpired token that was already revoked, for example because it was rotated elsewhere, all of the user's refresh sessions are revoked. Access tokens are stateless, so one already issued stays valid until it expires.

## 3.4 GET /auth/me

Returns the authenticated user's current information.

**Access:** Authenticated

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "firstName": "Admin",
    "lastName": "User",
    "email": "admin@example.com",
    "role": "ADMIN",
    "status": "ACTIVE"
  }
}
```

---

# 4. Dashboard

All dashboard endpoints require authentication. Unknown or repeated query parameters and invalid values return `400 VALIDATION_ERROR`.

## 4.1 GET /dashboard/overview

Returns the main dashboard statistics.

**Access:** Admin, Manager, Employee

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "totalProducts": 150,
    "totalCategories": 8,
    "totalSuppliers": 14,
    "totalStockQuantity": 2450,
    "lowStockProducts": 12,
    "outOfStockProducts": 5,
    "totalInventoryCostValue": "1250000.00"
  }
}
```

Calculation rules:

- Total Products counts ACTIVE products.
- Total Categories counts ACTIVE categories.
- Total Suppliers counts ACTIVE suppliers.
- Total Stock Quantity sums balances of ACTIVE products.
- Low Stock counts ACTIVE products with quantity greater than zero and less than or equal to minimum_stock.
- Out of Stock counts ACTIVE products with quantity equal to zero.
- Total Inventory Cost Value sums cost_price multiplied by current quantity for ACTIVE products.

## 4.2 GET /dashboard/low-stock

Returns ACTIVE products with quantity greater than zero and less than or equal to minimum_stock.

**Access:** Admin, Manager, Employee

Query parameters:

| Parameter | Type | Required | Description |
|---|---|---|---|
| page | integer | No | Page number, default 1 (maximum 1000000) |
| limit | integer | No | Items per page, default 20 (maximum 100) |
| lang | string | No | Language for name order (2.5) |

Items are sorted by quantity ascending, then by displayed product name and id. There are no other sort parameters.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "uuid",
        "name": "Wireless Mouse",
        "nameHy": "Անլար մկնիկ",
        "nameRu": "Беспроводная мышь",
        "sku": "WM-001",
        "quantity": 5,
        "minimumStock": 10
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalItems": 1,
      "totalPages": 1
    }
  }
}
```

## 4.3 GET /dashboard/recent-movements

Returns recent stock movements.

**Access:** Admin, Manager, Employee

Query parameters:

| Parameter | Type | Required | Description |
|---|---|---|---|
| limit | integer | No | Number of records, default 10 (maximum 100) |

Movements are sorted newest first, then by id. Corrective movements and the movements of INACTIVE and soft-deleted products are included, as in stock history.

Response: `200 OK`

```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "product": {
        "id": "uuid",
        "name": "Wireless Mouse",
        "nameHy": "Անլար մկնիկ",
        "nameRu": "Беспроводная мышь",
        "sku": "WM-001"
      },
      "type": "IN",
      "quantity": 20,
      "reason": "PURCHASE",
      "createdAt": "2026-12-01T10:30:00.000Z",
      "user": {
        "id": "uuid",
        "firstName": "John",
        "lastName": "Smith"
      }
    }
  ]
}
```

## 4.4 GET /dashboard/stock-statistics

Returns inventory statistics grouped by movement type.

**Access:** Admin, Manager, Employee

Query parameters:

| Parameter | Type | Required | Description |
|---|---|---|---|
| from | date (`YYYY-MM-DD`) | No | First day to include |
| to | date (`YYYY-MM-DD`) | No | Last day to include |

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "stockIn": 250,
    "stockOut": 180,
    "period": {
      "from": "2026-11-01",
      "to": "2026-11-30"
    }
  }
}
```

Calculation rules:

- `stockIn` and `stockOut` are the sums of movement quantities (units) of type IN and OUT, not numbers of movements. Each is `0` when there are none.
- Corrective movements and the movements of INACTIVE and soft-deleted products are included, so that the totals match stock history. A corrected Stock In of 100 counts as 100 in and 100 out.

Date rules:

- Dates are UTC calendar days, and both ends are inclusive, as in 9.1.
- A missing `from` defaults to the first day of the current UTC month, and a missing `to` to its last day, each independently. `period` returns the dates used.
- Any other format, a date that does not exist, or a `from` later than `to` returns `400 VALIDATION_ERROR`. This applies after the defaults, so a `from` after the current month needs a `to`.

## 4.5 GET /dashboard/out-of-stock

Returns ACTIVE products with quantity equal to zero.

**Access:** Admin, Manager, Employee

Query parameters: `page`, `limit` and `lang`, as in 4.2.

Response: `200 OK`, with the shape shown in 4.2, where `quantity` is always `0`.

Items are sorted by displayed product name ascending, then by id. There are no other sort parameters.

---

# 5. Products

## 5.0 Common Rules

- Every endpoint returns a product in the shape shown in 5.2, except `DELETE`.
- `costPrice` and `sellingPrice` are decimal strings from `0` to `999999999999.99` with at most two decimals. JSON numbers are rejected, and nothing is rounded. Responses always show two decimals.
- `name`, `nameHy` and `nameRu` are at most 200 characters and `sku` at most 100. All are trimmed. `name` and `sku` are required, and every non-blank value must contain a visible character.
- Names need not be unique in any language.
- SKUs are unique ignoring letter case, including those of soft-deleted products: `ABC-123` and `abc-123` are duplicates (`409 DUPLICATE_RESOURCE`). The SKU is stored and returned as entered.
- `description`, `descriptionHy` and `descriptionRu` are optional text, each of at most 2000 characters (Unicode code points, counted after trimming); `null` or a blank string stores none. A longer one returns `400 VALIDATION_ERROR`.
- `minimumStock` is an integer from `0` to `2147483647`, default `0`.
- `quantity` is read-only; sending it, or any other unknown field, returns `400 VALIDATION_ERROR`.
- A soft-deleted product is treated as absent: reading, updating or deleting it returns `404 RESOURCE_NOT_FOUND`.

## 5.1 GET /products

Returns a paginated product list.

**Access:** Admin, Manager, Employee

Query parameters:

| Parameter | Type | Required | Description |
|---|---|---|---|
| page | integer | No | Page number, default 1 |
| limit | integer | No | Items per page, default 20 |
| search | string | No | Part of the product name in any language, or of the SKU, ignoring case |
| categoryId | UUID | No | Filter by category |
| supplierId | UUID | No | Filter by supplier |
| status | string | No | ACTIVE or INACTIVE |
| sortBy | string | No | name, sku, costPrice, sellingPrice, createdAt (default) |
| sortOrder | string | No | asc or desc (default) |
| lang | string | No | Language for `sortBy=name` (2.5) |

`sortBy=name` sorts by the displayed name for `lang`. With another `sortBy`, `lang` has no effect.

Without `status`, both ACTIVE and INACTIVE products are returned. Soft-deleted products are excluded from normal lists.

`limit` is at most 100. Unknown query parameters are rejected.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "uuid",
        "name": "Wireless Mouse",
        "nameHy": "Անլար մկնիկ",
        "nameRu": "Беспроводная мышь",
        "sku": "WM-001",
        "description": "Wireless optical mouse",
        "descriptionHy": null,
        "descriptionRu": null,
        "category": {
          "id": "uuid",
          "name": "Electronics",
          "nameHy": "Էլեկտրոնիկա",
          "nameRu": "Электроника"
        },
        "supplier": {
          "id": "uuid",
          "name": "ABC Supplies"
        },
        "costPrice": "5000.00",
        "sellingPrice": "7500.00",
        "minimumStock": 10,
        "status": "ACTIVE",
        "quantity": 25,
        "createdAt": "2026-12-01T10:30:00.000Z",
        "updatedAt": "2026-12-01T10:30:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalItems": 1,
      "totalPages": 1
    }
  }
}
```

## 5.2 GET /products/:id

Returns a single product.

**Access:** Admin, Manager, Employee

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "Wireless Mouse",
    "nameHy": "Անլար մկնիկ",
    "nameRu": "Беспроводная мышь",
    "sku": "WM-001",
    "description": "Wireless optical mouse",
    "descriptionHy": null,
    "descriptionRu": null,
    "category": {
      "id": "uuid",
      "name": "Electronics",
      "nameHy": "Էլեկտրոնիկա",
      "nameRu": "Электроника"
    },
    "supplier": null,
    "costPrice": "5000.00",
    "sellingPrice": "7500.00",
    "minimumStock": 10,
    "status": "ACTIVE",
    "quantity": 25,
    "createdAt": "2026-12-01T10:30:00.000Z",
    "updatedAt": "2026-12-01T10:30:00.000Z"
  }
}
```

## 5.3 POST /products

Creates a product.

**Access:** Admin, Manager

Request:

```json
{
  "name": "Wireless Mouse",
  "nameHy": "Անլար մկնիկ",
  "nameRu": "Беспроводная мышь",
  "sku": "WM-001",
  "description": "Wireless optical mouse",
  "descriptionHy": null,
  "descriptionRu": null,
  "categoryId": "uuid",
  "supplierId": "uuid",
  "costPrice": "5000.00",
  "sellingPrice": "7500.00",
  "minimumStock": 10
}
```

`nameHy`, `nameRu`, the three descriptions, `supplierId` and `minimumStock` are optional. A new product is always ACTIVE.

Response: `201 Created`, with the product as in 5.2 and `quantity` 0.

Rules:

- SKU must be unique (`409 DUPLICATE_RESOURCE`, with `details` naming `sku`).
- Product names may repeat.
- Category must exist (`404 RESOURCE_NOT_FOUND`) and be ACTIVE (`409 INVALID_OPERATION`).
- Supplier, if provided, must exist and be ACTIVE, with the same errors.
- Prices cannot be negative.
- Minimum stock cannot be negative.
- Inventory balance must be created with quantity zero.
- Product and inventory balance creation must be transactional.

## 5.4 PATCH /products/:id

Updates product information.

**Access:** Admin, Manager

Request:

```json
{
  "name": "Wireless Mouse Pro",
  "sellingPrice": "8500.00",
  "minimumStock": 15
}
```

All fields are optional, but at least one field must be provided. The fields are those of 5.3 and `status`. `"supplierId": null` removes the supplier.

To deactivate or reactivate:

```json
{
  "status": "INACTIVE"
}
```

`status` accepts only `ACTIVE` and `INACTIVE`; deletion uses 5.5.

Response: `200 OK`, with the product as in 5.2.

Rules:

- Product must exist and not be soft-deleted.
- SKU must remain unique (`409 DUPLICATE_RESOURCE`, with `details` naming `sku`).
- A newly assigned category or supplier must exist and be ACTIVE, with the errors of 5.3.
- A product keeps a category or supplier that was deactivated after it was assigned. Sending the current id again is not a new assignment.
- Inventory quantity cannot be changed through this endpoint.

## 5.5 DELETE /products/:id

Soft-deletes a product.

**Access:** Admin, Manager

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "status": "DELETED",
    "deletedAt": "2026-12-01T10:30:00.000Z"
  }
}
```

The product record, inventory balance, and movement history must remain in the database.

---

# 6. Categories

## 6.0 Common Rules

- Every endpoint returns a category in the shape shown in 6.1, except `DELETE`.
- `name` is required. `nameHy` and `nameRu` are optional. Each is trimmed, at most 150 characters and, unless blank, must contain a visible character. They are stored and returned as entered.
- Names are unique ignoring letter case in each displayed language, which is the translation or the English name when there is none: `Tools` and `tools` are duplicates.
- On a conflict, `details` has one entry whose `field` is `name`, `nameHy` or `nameRu`, for the language in which the displayed name is taken. Through the English fallback, this can be a translation that was not sent. If several languages conflict, one is named.
- `description`, `descriptionHy` and `descriptionRu` are optional text; `null` or a blank string stores none. Only the request body limit bounds their length.
- `productCount` is the number of products in the category that are not soft-deleted.
- An unknown id returns `404 RESOURCE_NOT_FOUND`, and a taken name `409 DUPLICATE_RESOURCE`.
- Unknown body fields, and unknown query parameters on the list endpoint, are rejected.

## 6.1 GET /categories

Returns categories.

**Access:** Admin, Manager, Employee

Query parameters:

| Parameter | Type | Required |
|---|---|---|
| page | integer | No |
| limit | integer | No |
| search | string | No |
| status | ACTIVE or INACTIVE | No |

`page` defaults to 1 and `limit` to 20, at most 100. `search` matches part of the name in any language, ignoring case. Categories are returned newest first.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "uuid",
        "name": "Electronics",
        "nameHy": "Էլեկտրոնիկա",
        "nameRu": "Электроника",
        "description": "Electronic products",
        "descriptionHy": null,
        "descriptionRu": null,
        "status": "ACTIVE",
        "productCount": 15
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalItems": 1,
      "totalPages": 1
    }
  }
}
```

## 6.2 GET /categories/:id

Returns one category.

**Access:** Admin, Manager, Employee

Response: `200 OK`

## 6.3 POST /categories

Creates a category.

**Access:** Admin, Manager

Request:

```json
{
  "name": "Electronics",
  "nameHy": "Էլեկտրոնիկա",
  "nameRu": "Электроника",
  "description": "Electronic products",
  "descriptionHy": null,
  "descriptionRu": null
}
```

Response: `201 Created`

## 6.4 PATCH /categories/:id

Updates category information or status.

**Access:** Admin, Manager

Request:

```json
{
  "name": "Consumer Electronics",
  "description": "Consumer electronic products"
}
```

To deactivate or reactivate:

```json
{
  "status": "INACTIVE"
}
```

Response: `200 OK`

Inactive categories cannot be newly assigned to new or existing products. Products that already reference them keep the reference.

## 6.5 DELETE /categories/:id

Physically deletes a category.

**Access:** Admin only

Rules:

- Category must exist.
- Category must not be referenced by any products, including soft-deleted ones. Its `productCount` can therefore be 0 while deletion is still refused.
- If products reference the category, return `409 RESOURCE_IN_USE`.
- No cascading deletion is allowed.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "message": "Category deleted successfully."
  }
}
```

---

# 7. Suppliers

## 7.0 Common Rules

- Every endpoint returns a supplier in the shape shown in 7.1, except `DELETE`.
- Responses under `/suppliers` are sent with `Cache-Control: no-store`.
- `name` is required, trimmed, at most 200 characters and must contain a visible character. It need not be unique.
- `contactPerson` (at most 150 characters), `email` (at most 255), `phone` (at most 50), `address` and `description` are optional text, trimmed; `null` or a blank string stores none. Only the request body limit bounds the length of `address` and `description`.
- `email` must be a valid address and is stored as entered. The format of `phone` is not checked.
- `productCount` is the number of products of the supplier that are not soft-deleted.
- An unknown id returns `404 RESOURCE_NOT_FOUND`.
- Unknown body fields, and unknown query parameters on the list endpoint, are rejected.

## 7.1 GET /suppliers

Returns suppliers.

**Access:** Admin, Manager, Employee

Query parameters:

| Parameter | Type | Required |
|---|---|---|
| page | integer | No |
| limit | integer | No |
| search | string | No |
| status | ACTIVE or INACTIVE | No |

`page` defaults to 1 and `limit` to 20, at most 100. `search` matches part of the name, ignoring case. Suppliers are returned newest first.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "uuid",
        "name": "ABC Supplies",
        "contactPerson": "John Smith",
        "email": "contact@example.com",
        "phone": "+37400000000",
        "address": "Yerevan, Armenia",
        "description": "Electronics supplier",
        "status": "ACTIVE",
        "productCount": 10
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalItems": 1,
      "totalPages": 1
    }
  }
}
```

## 7.2 GET /suppliers/:id

Returns one supplier.

**Access:** Admin, Manager, Employee

Response: `200 OK`

## 7.3 POST /suppliers

Creates a supplier.

**Access:** Admin, Manager

Request:

```json
{
  "name": "ABC Supplies",
  "contactPerson": "John Smith",
  "email": "contact@example.com",
  "phone": "+37400000000",
  "address": "Yerevan, Armenia",
  "description": "Electronics supplier"
}
```

Response: `201 Created`

## 7.4 PATCH /suppliers/:id

Updates supplier information or status.

**Access:** Admin, Manager

Request:

```json
{
  "name": "ABC Electronics",
  "phone": "+37400000001"
}
```

To deactivate or reactivate:

```json
{
  "status": "INACTIVE"
}
```

Response: `200 OK`

Inactive suppliers cannot be newly assigned to new or existing products or used in new Stock In operations. Products that already reference them keep the reference.

## 7.5 DELETE /suppliers/:id

Physically deletes a supplier.

**Access:** Admin only

Rules:

- Supplier must exist.
- Supplier must not be referenced by any products, including soft-deleted ones. Its `productCount` can therefore be 0 while deletion is still refused.
- Supplier must not be referenced by stock movements.
- If references exist, return `409 RESOURCE_IN_USE`.
- No cascading deletion is allowed.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "message": "Supplier deleted successfully."
  }
}
```

---

# 8. Stock Operations

Stock operations change inventory quantities and create immutable history records.

All stock operations must be transactional.

## 8.0 Common Rules

- `quantity` is an integer from `1` to `2147483647`.
- `reference` is optional, at most 150 characters.
- `notes` is optional, at most 2,000 characters.
- `reference` and `notes` are trimmed, and their limits apply to the trimmed value. `null` or a blank value means none.
- Unknown fields are rejected with `400 VALIDATION_ERROR`.

## 8.1 POST /stock/in

Adds inventory.

**Access:** Admin, Manager, Employee

Request:

```json
{
  "productId": "uuid",
  "quantity": 20,
  "reason": "PURCHASE",
  "supplierId": "uuid",
  "reference": "INV-2026-001",
  "notes": "Initial delivery"
}
```

Response: `201 Created`

```json
{
  "success": true,
  "data": {
    "movement": {
      "id": "uuid",
      "productId": "uuid",
      "type": "IN",
      "quantity": 20,
      "previousStock": 0,
      "newStock": 20,
      "reason": "PURCHASE",
      "createdAt": "2026-12-01T10:30:00.000Z"
    },
    "balance": {
      "productId": "uuid",
      "quantity": 20
    }
  }
}
```

Allowed reasons:

- PURCHASE
- CUSTOMER_RETURN
- INITIAL_STOCK
- MANUAL_ADDITION
- OTHER

Rules:

- Product must be ACTIVE.
- Quantity must be a positive integer.
- `supplierId` is optional and may be `null`.
- Supplier, if provided, must be ACTIVE. It may be used with any reason and need not be the product's assigned supplier.
- `INITIAL_STOCK` is allowed only while the product has no stock movements of any kind.
- Previous and new balances must be recorded.
- Balance update and movement creation must happen in one transaction.

Errors:

| Case | Response |
|---|---|
| Unknown or soft-deleted product | `404 RESOURCE_NOT_FOUND` |
| Inactive product | `409 INVALID_OPERATION` |
| Unknown supplier | `404 RESOURCE_NOT_FOUND` |
| Inactive supplier | `409 INVALID_OPERATION` |
| `INITIAL_STOCK` for a product that already has a stock movement | `409 INVALID_OPERATION` |
| Resulting stock would exceed `2147483647` | `409 INVALID_OPERATION` |

## 8.2 POST /stock/out

Removes inventory.

**Access:** Admin, Manager, Employee

Request:

```json
{
  "productId": "uuid",
  "quantity": 5,
  "reason": "DAMAGED",
  "reference": "OUT-2026-001",
  "notes": "Damaged packaging"
}
```

Response: `201 Created`

```json
{
  "success": true,
  "data": {
    "movement": {
      "id": "uuid",
      "productId": "uuid",
      "type": "OUT",
      "quantity": 5,
      "previousStock": 20,
      "newStock": 15,
      "reason": "DAMAGED",
      "createdAt": "2026-12-01T11:00:00.000Z"
    },
    "balance": {
      "productId": "uuid",
      "quantity": 15
    }
  }
}
```

Allowed reasons:

- DAMAGED
- EXPIRED
- LOST
- INTERNAL_USE
- OTHER

Rules:

- Product must be ACTIVE.
- Quantity must be a positive integer.
- Requested quantity cannot exceed available stock.
- `supplierId` is not accepted.
- Stock cannot become negative.
- Balance update and movement creation must happen in one transaction.

An unknown or soft-deleted product returns `404 RESOURCE_NOT_FOUND`, and an inactive product `409 INVALID_OPERATION`.

Insufficient stock response:

`409 Conflict`

```json
{
  "success": false,
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Insufficient stock for this operation."
  }
}
```

---

# 9. Stock History

## 9.0 Common Rules

- Responses under `/stock` are sent with `Cache-Control: no-store`, including errors.

## 9.1 GET /stock/history

Returns stock movement history.

**Access:** Admin, Manager, Employee

Query parameters:

| Parameter | Type | Required | Description |
|---|---|---|---|
| page | integer | No | Page number |
| limit | integer | No | Items per page |
| productId | UUID | No | Filter by product |
| userId | UUID | No | Filter by user |
| type | IN or OUT | No | Movement type |
| reason | string | No | Movement reason: one of the Stock In or Stock Out reasons in section 8 |
| from | date (`YYYY-MM-DD`) | No | First day to include |
| to | date (`YYYY-MM-DD`) | No | Last day to include |
| search | string | No | Search by product name in any language, or by SKU |

`page` defaults to `1` (maximum `1000000`) and `limit` to `20` (maximum `100`). `search` ignores letter case and surrounding spaces and is at most 255 characters; a blank value is ignored. Unknown or repeated parameters and invalid values return `400 VALIDATION_ERROR`.

Date filters:

- Dates are UTC calendar days, and both ends are inclusive: from `00:00:00.000Z` on `from` through the end of `to`.
- Either parameter may be used alone. `from` and `to` may be the same day.
- Any other format, a date that does not exist, or a `from` later than `to` returns `400 VALIDATION_ERROR`.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "uuid",
        "product": {
          "id": "uuid",
          "name": "Wireless Mouse",
          "nameHy": "Անլար մկնիկ",
          "nameRu": "Беспроводная мышь",
          "sku": "WM-001"
        },
        "user": {
          "id": "uuid",
          "firstName": "John",
          "lastName": "Smith"
        },
        "type": "IN",
        "quantity": 20,
        "previousStock": 0,
        "newStock": 20,
        "reason": "PURCHASE",
        "supplier": {
          "id": "uuid",
          "name": "ABC Supplies"
        },
        "reference": "INV-2026-001",
        "notes": "Initial delivery",
        "correctsMovementId": null,
        "createdAt": "2026-12-01T10:30:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalItems": 1,
      "totalPages": 1
    }
  }
}
```

`supplier`, `reference`, `notes` and `correctsMovementId` are `null` when there is none. Product, user and supplier details are their current values. Movements of soft-deleted products are included.

History is ordered by creation timestamp descending (newest first). Movements with the same timestamp are ordered by `id`, so that pages stay stable. There are no sort parameters.

## 9.2 GET /stock/history/:id

Returns one stock movement, including its correction relationship where applicable.

**Access:** Admin, Manager, Employee

Response: `200 OK`. `data` is one movement with the fields of an item in 9.1, plus `correctedByMovementId`:

- `correctsMovementId`: the movement that this one corrects, or `null`.
- `correctedByMovementId`: the movement that corrects this one, or `null`. It is returned by this endpoint only.

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "product": {
      "id": "uuid",
      "name": "Wireless Mouse",
      "nameHy": "Անլար մկնիկ",
      "nameRu": "Беспроводная мышь",
      "sku": "WM-001"
    },
    "user": {
      "id": "uuid",
      "firstName": "John",
      "lastName": "Smith"
    },
    "type": "IN",
    "quantity": 20,
    "previousStock": 0,
    "newStock": 20,
    "reason": "PURCHASE",
    "supplier": null,
    "reference": "INV-2026-001",
    "notes": null,
    "correctsMovementId": null,
    "correctedByMovementId": null,
    "createdAt": "2026-12-01T10:30:00.000Z"
  }
}
```

An unknown movement returns `404 RESOURCE_NOT_FOUND`, and an `id` that is not a UUID `400 VALIDATION_ERROR`.

---

# 10. Inventory Balances

## 10.1 GET /stock/balances

Returns current inventory balances.

**Access:** Admin, Manager, Employee

Responses are sent with `Cache-Control: no-store`, including errors.

Query parameters:

| Parameter | Type | Required |
|---|---|---|
| page | integer | No |
| limit | integer | No |
| productId | UUID | No |
| categoryId | UUID | No |
| search | string | No |
| lang | `en`, `hy` or `ru` | No |

`page`, `limit` and `search` follow the rules in 9.1; `lang` is described in 2.5; `search` matches product name in any language, or SKU. Unknown or repeated parameters and invalid values return `400 VALIDATION_ERROR`.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "productId": "uuid",
        "productName": "Wireless Mouse",
        "productNameHy": "Անլար մկնիկ",
        "productNameRu": "Беспроводная мышь",
        "sku": "WM-001",
        "category": {
          "id": "uuid",
          "name": "Electronics",
          "nameHy": "Էլեկտրոնիկա",
          "nameRu": null
        },
        "quantity": 25,
        "minimumStock": 10,
        "productStatus": "ACTIVE",
        "updatedAt": "2026-12-01T10:30:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalItems": 1,
      "totalPages": 1
    }
  }
}
```

`category` is the product's category, ACTIVE or INACTIVE, with `name`, `nameHy` and `nameRu` (2.5); the product's own names keep the `productName` prefix.

Normal balance listings exclude soft-deleted products, even when `productId` names one. ACTIVE and INACTIVE products are both included, and `productStatus` says which each item is (`ACTIVE` or `INACTIVE`).

Items are sorted by displayed product name ascending, then by product id. Letter case and accents sort according to the database collation. There are no other sort parameters.

---

# 11. Stock Movement Corrections

Corrections are implemented as compensating stock movements.

The original movement must never be modified or deleted.

## 11.1 POST /stock/history/:id/correction

Creates a corrective movement for an existing movement.

**Access:** Admin only

Request:

```json
{
  "reason": "OTHER",
  "notes": "Correction of an incorrectly recorded stock operation"
}
```

`:id` is the UUID of the original movement.

| Field | Required | Rules |
|---|---|---|
| `reason` | Yes | A reason allowed for the corrective direction (see below) |
| `notes` | No | At most 2,000 characters after trimming. `null` or a blank value means none |

Unknown fields, including `productId`, `quantity`, `type`, `supplierId` and `reference`, are rejected with `400 VALIDATION_ERROR`.

The product and quantity are derived from the original movement.

The correction direction is opposite to the original movement:

- Original IN → corrective OUT.
- Original OUT → corrective IN.

The allowed reasons are those of the corrective direction, not of the original movement:

- Corrective IN: the Stock In reasons in 8.1.
- Corrective OUT: the Stock Out reasons in 8.2.

`INITIAL_STOCK` cannot be used in practice: the product already has a movement, so the request fails with `409 INVALID_OPERATION`.

Response: `201 Created`

```json
{
  "success": true,
  "data": {
    "movement": {
      "id": "uuid",
      "productId": "uuid",
      "type": "OUT",
      "quantity": 20,
      "previousStock": 20,
      "newStock": 0,
      "reason": "OTHER",
      "correctsMovementId": "original-movement-uuid",
      "createdAt": "2026-12-01T12:00:00.000Z"
    }
  }
}
```

Rules:

- Original movement must exist.
- The product must be ACTIVE. An inactive product has to be reactivated before its movements can be corrected. Movements of a soft-deleted product cannot be corrected.
- Original movement must not already have a correction.
- A corrective movement can itself be corrected, once. This does not allow a second direct correction of the movement it corrected.
- A movement cannot correct itself.
- Corrective movements cannot create negative inventory.
- Correction and balance update must occur in one transaction.
- Original movement remains unchanged.
- A corrective movement has no supplier and no reference.

Errors:

| Case | Response |
|---|---|
| `:id` is not a UUID, or the body is invalid | `400 VALIDATION_ERROR` |
| `reason` not allowed for the corrective direction | `400 VALIDATION_ERROR` |
| Unknown movement | `404 RESOURCE_NOT_FOUND` |
| Soft-deleted product | `404 RESOURCE_NOT_FOUND` |
| Inactive product | `409 INVALID_OPERATION` |
| Movement already corrected | `409 INVALID_OPERATION` |
| `INITIAL_STOCK` as the reason of a corrective IN | `409 INVALID_OPERATION` |
| Resulting stock would exceed `2147483647` | `409 INVALID_OPERATION` |
| Resulting stock would be negative | `409 INSUFFICIENT_STOCK` |

---

# 12. User Management

Only Admin can create users and manage their roles.

All user management endpoints require authentication.

## 12.0 Common Rules

**Access:** Admin only. A missing or invalid access token returns `401 UNAUTHORIZED`; an inactive account `403 ACCOUNT_INACTIVE`; a Manager or Employee `403 FORBIDDEN`. These checks come before the field validation below; errors reading the body (section 2.4) can be returned first.

**User object:**

```json
{
  "id": "uuid",
  "firstName": "John",
  "lastName": "Smith",
  "email": "john@example.com",
  "role": "MANAGER",
  "status": "ACTIVE",
  "createdAt": "2026-12-01T10:30:00.000Z"
}
```

**Validation** (failures return `400 VALIDATION_ERROR` with `details`):

- `firstName`, `lastName`: trimmed, 1–100 characters, without null or unpaired surrogate characters, and with at least one visible character.
- `email`: a valid address of at most 255 characters; it is trimmed and lower-cased.
- `password` (new passwords): at least 12 characters and at most 72 bytes (the bcrypt limit); it cannot consist only of spaces or invisible characters.
- `id` in the path: a UUID.
- Unknown body fields and query parameters are rejected.

Every write checks the requester's Admin access again inside its transaction; if it was removed while the request was in progress, nothing changes and the response is `403 FORBIDDEN`.

Responses under `/users` are sent with `Cache-Control: no-store`. There is no endpoint that deletes a user; accounts are deactivated.

## 12.1 GET /users

Returns a paginated list of users.

**Access:** Admin

Query parameters:

| Parameter | Type | Required | Description |
|---|---|---|---|
| page | integer | No | 1–1000000, default 1 |
| limit | integer | No | 1–100, default 20 |
| search | string | No | Up to 255 characters; matches part of the first name, last name or email, ignoring case. Each field is matched on its own |
| role | ADMIN, MANAGER, EMPLOYEE | No | Filter by role |
| status | ACTIVE, INACTIVE | No | Filter by status |

Users are sorted newest first. `totalPages` is `0` when nothing matches.

Response: `200 OK`

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "uuid",
        "firstName": "John",
        "lastName": "Smith",
        "email": "john@example.com",
        "role": "MANAGER",
        "status": "ACTIVE",
        "createdAt": "2026-12-01T10:30:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "totalItems": 1,
      "totalPages": 1
    }
  }
}
```

Password hashes and refresh token data must never be included.

## 12.2 GET /users/:id

Returns one user.

**Access:** Admin

Response: `200 OK` with the user object in `data`. An unknown id returns `404 RESOURCE_NOT_FOUND`.

## 12.3 POST /users

Creates a new user.

**Access:** Admin

Request:

```json
{
  "firstName": "John",
  "lastName": "Smith",
  "email": "john@example.com",
  "password": "Password123!",
  "role": "EMPLOYEE"
}
```

Response: `201 Created`. Unlike the other endpoints, the user object here has no `createdAt`.

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "firstName": "John",
    "lastName": "Smith",
    "email": "john@example.com",
    "role": "EMPLOYEE",
    "status": "ACTIVE"
  }
}
```

Rules:

- All five fields are required. The new account is ACTIVE.
- Email must be unique; a duplicate returns `409 DUPLICATE_RESOURCE`, with `details` naming `email`.
- Password must meet the requirements in 12.0.
- Password must be hashed before storage.
- Public registration is not supported.

## 12.4 PATCH /users/:id

Updates user information.

**Access:** Admin

Request:

```json
{
  "firstName": "Jonathan",
  "lastName": "Smith",
  "email": "jonathan@example.com"
}
```

Response: `200 OK` with the updated user object.

Rules:

- At least one of `firstName`, `lastName` and `email` is required.
- `role`, `status` and `password` cannot be changed here.
- Changing the email does not revoke sessions.
- An email used by another account returns `409 DUPLICATE_RESOURCE`, with `details` naming `email`; an unknown id `404 RESOURCE_NOT_FOUND`.

## 12.5 PATCH /users/:id/role

Changes a user's role.

**Access:** Admin

Request:

```json
{
  "role": "MANAGER"
}
```

Response: `200 OK`

Response data is the updated user object.

Rules:

- The new role must apply to subsequent protected requests. Sessions are not revoked: access tokens carry no role, and the current role is read from the database on every request.
- Changing your own role returns `409 INVALID_OPERATION`.
- A change that would leave no active Admin returns `409 INVALID_OPERATION`.
- An unknown id returns `404 RESOURCE_NOT_FOUND`.

## 12.6 PATCH /users/:id/status

Activates or deactivates a user.

**Access:** Admin

Request:

```json
{
  "status": "INACTIVE"
}
```

Response: `200 OK` with the updated user object.

Rules:

- Setting the current status again succeeds.
- An Admin cannot deactivate their own account (`409 INVALID_OPERATION`).
- Reactivation does not restore revoked sessions; the user must log in again.
- An unknown id returns `404 RESOURCE_NOT_FOUND`.
- Deactivated users cannot access protected functionality.
- All active refresh sessions must be revoked when a user is deactivated.
- The last active Admin cannot be deactivated (`409 INVALID_OPERATION`).
- The backend must verify this rule transactionally to prevent concurrent changes from leaving the system without an active Admin.

## 12.7 PATCH /users/:id/password

Sets a new password for a user.

**Access:** Admin

Request:

```json
{
  "password": "New-Password-123"
}
```

Response: `200 OK` with the user object.

Rules:

- The password must meet the requirements in 12.0 and is hashed before storage.
- All of the user's refresh sessions are revoked, so they must log in again with the new password. An access token already issued stays valid until it expires.
- An Admin may reset their own password; their refresh sessions are revoked too.
- An unknown id returns `404 RESOURCE_NOT_FOUND`.

---

# 13. Endpoint Summary

| Method | Endpoint | Access |
|---|---|---|
| POST | /auth/login | Public |
| POST | /auth/refresh | Refresh cookie |
| POST | /auth/logout | Authenticated |
| GET | /auth/me | Authenticated |
| GET | /dashboard/overview | All roles |
| GET | /dashboard/low-stock | All roles |
| GET | /dashboard/out-of-stock | All roles |
| GET | /dashboard/recent-movements | All roles |
| GET | /dashboard/stock-statistics | All roles |
| GET | /products | All roles |
| GET | /products/:id | All roles |
| POST | /products | Admin, Manager |
| PATCH | /products/:id | Admin, Manager |
| DELETE | /products/:id | Admin, Manager |
| GET | /categories | All roles |
| GET | /categories/:id | All roles |
| POST | /categories | Admin, Manager |
| PATCH | /categories/:id | Admin, Manager |
| DELETE | /categories/:id | Admin |
| GET | /suppliers | All roles |
| GET | /suppliers/:id | All roles |
| POST | /suppliers | Admin, Manager |
| PATCH | /suppliers/:id | Admin, Manager |
| DELETE | /suppliers/:id | Admin |
| POST | /stock/in | All roles |
| POST | /stock/out | All roles |
| GET | /stock/history | All roles |
| GET | /stock/history/:id | All roles |
| GET | /stock/balances | All roles |
| POST | /stock/history/:id/correction | Admin |
| GET | /users | Admin |
| GET | /users/:id | Admin |
| POST | /users | Admin |
| PATCH | /users/:id | Admin |
| PATCH | /users/:id/role | Admin |
| PATCH | /users/:id/status | Admin |
| PATCH | /users/:id/password | Admin |

---

# 14. Validation Requirements

All request data must be validated with Zod.

Validation must cover:

- UUID identifiers.
- Required fields.
- String length limits.
- Multilingual fields (2.5).
- Email format.
- Password requirements.
- Enum values.
- Numeric ranges.
- Positive integer stock quantities.
- Decimal monetary values.
- Pagination parameters.
- Date ranges.
- Valid sort fields and sort directions.
- Allowed status transitions.

Unknown or unsupported request fields should be rejected where appropriate.

PATCH requests must contain at least one valid field.

---

# 15. Security Requirements

The API must enforce:

1. JWT authentication for protected endpoints.
2. Role-based authorization.
3. Active user status verification.
4. Password hashing.
5. Refresh token rotation and revocation.
6. HttpOnly refresh token cookies.
7. CSRF protection for cookie-based refresh operations where applicable.
8. Zod request validation.
9. Rate limiting for authentication endpoints.
10. Secure CORS configuration.
11. Production-safe error responses.
12. No exposure of passwords, password hashes, or refresh token hashes.

The frontend must not be considered a security boundary.

All authorization decisions must be enforced on the backend.

---

# 16. Implementation Notes

The API contract is the reference for backend and frontend implementation.

Before implementation:

- Request and response DTOs must be aligned with database models.
- Zod schemas must reflect the API contract.
- API errors must use consistent codes.
- Pagination behavior must be consistent across list endpoints.
- Role permissions must match `rbac-permissions.md`.
- Transactional stock operations must follow `architecture.md` and `database-design.md`.

If implementation requires changing an API contract, the corresponding documentation must be updated.

---

**End of API Specification Document**

**Document:** api-specification.md  
**Version:** 1.0  
**Project:** Inventory Management System