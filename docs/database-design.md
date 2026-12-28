# Inventory Management System
## Database Design Document

**Version:** 1.0  
**Status:** Draft  
**Database:** PostgreSQL  
**ORM:** Prisma

---

# 1. Database Overview

## 1.1 Purpose

This document defines the database structure for the Inventory Management System.

It describes:

- Database tables.
- Columns and data types.
- Primary and foreign keys.
- Relationships between entities.
- Constraints and indexes.
- Inventory balance management.
- Stock movement history.
- Data integrity requirements.

The database must preserve inventory consistency, historical records, and referential integrity.

## 1.2 Database Technology

The application uses:

- PostgreSQL as the relational database.
- Prisma ORM for database access.
- Prisma Migrate for schema migrations.

UUID is used as the primary identifier for application entities.

Monetary values use exact decimal types. Floating-point types must not be used for financial calculations.

## 1.3 Entity Overview

The database consists of the following tables:

| Table | Purpose |
|---|---|
| users | Application users and roles |
| categories | Product categories |
| suppliers | Product suppliers |
| products | Product information |
| inventory_balances | Current inventory quantities |
| stock_movements | Immutable stock operation history |
| refresh_tokens | Authentication refresh sessions |

---

# 2. Database Relationships

The main relationships are:

```text
users
  |
  | 1:N
  |
  +-------------------- stock_movements
  |
  +-------------------- refresh_tokens


categories
  |
  | 1:N
  |
  +-------------------- products
                          |
                          | 1:1
                          |
                          +---- inventory_balances
                          |
                          | 1:N
                          |
                          +---- stock_movements
                          |
                          | N:1
                          |
                          +---- suppliers


stock_movements
  |
  | Self-reference
  |
  +---- corrective movement
```

Relationship rules:

- A category can contain multiple products.
- A supplier can be associated with multiple products.
- A product belongs to one category.
- A product may optionally reference one supplier.
- A product has exactly one inventory balance.
- A product can have multiple stock movements.
- A user can perform multiple stock movements.
- A user can have multiple refresh token records.
- A stock movement can reference another movement as its correction target.

---

# 3. Enums

The database uses PostgreSQL enums for fields with predefined values.

## 3.1 UserRole

```text
ADMIN
MANAGER
EMPLOYEE
```

## 3.2 UserStatus

```text
ACTIVE
INACTIVE
```

## 3.3 ProductStatus

```text
ACTIVE
INACTIVE
DELETED
```

`DELETED` represents a soft-deleted product. The record remains in the database.

## 3.4 EntityStatus

Used by categories and suppliers:

```text
ACTIVE
INACTIVE
```

## 3.5 StockMovementType

```text
IN
OUT
```

## 3.6 StockInReason

```text
PURCHASE
CUSTOMER_RETURN
INITIAL_STOCK
MANUAL_ADDITION
OTHER
```

## 3.7 StockOutReason

```text
DAMAGED
EXPIRED
LOST
INTERNAL_USE
OTHER
```

---

# 4. Table Definitions

## 4.1 users

Stores application user accounts.

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | User identifier |
| first_name | VARCHAR(100) | NOT NULL | First name |
| last_name | VARCHAR(100) | NOT NULL | Last name |
| email | VARCHAR(255) | UNIQUE, NOT NULL | Login email |
| password_hash | VARCHAR(255) | NOT NULL | Hashed password |
| role | UserRole | NOT NULL | User role |
| status | UserStatus | NOT NULL, DEFAULT ACTIVE | Account status |
| created_at | TIMESTAMPTZ | NOT NULL | Creation timestamp |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update timestamp |

Rules:

- Email must be unique.
- Passwords must never be stored in plain text.
- Only Admin can create users and assign roles.
- Public registration is not supported.
- Deactivated users cannot authenticate or use protected functionality.
- The application must prevent deactivation of the last active Admin.

## 4.2 categories

Stores product categories.

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Category identifier |
| name | VARCHAR(150) | NOT NULL, unique per displayed language (6.1) | Category name in English |
| name_hy | VARCHAR(150) | NULL | Category name in Armenian |
| name_ru | VARCHAR(150) | NULL | Category name in Russian |
| description | TEXT | NULL | Description in English |
| description_hy | TEXT | NULL | Description in Armenian |
| description_ru | TEXT | NULL | Description in Russian |
| status | EntityStatus | NOT NULL, DEFAULT ACTIVE | Category status |
| created_at | TIMESTAMPTZ | NOT NULL | Creation timestamp |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update timestamp |

Rules:

- The English name is required; the Armenian and Russian names and all descriptions are optional.
- Names must be unique ignoring letter case in each displayed language (6.1).
- A missing translation is stored as NULL, never as a blank string.
- Inactive categories cannot be newly assigned to products.
- Existing product relationships must remain intact when a category becomes inactive.
- Physical deletion is allowed only when no products reference the category.
- Physical deletion must never cascade-delete products.

## 4.3 suppliers

Stores supplier information.

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Supplier identifier |
| name | VARCHAR(200) | NOT NULL | Supplier name |
| contact_person | VARCHAR(150) | NULL | Contact person |
| email | VARCHAR(255) | NULL | Email address |
| phone | VARCHAR(50) | NULL | Phone number |
| address | TEXT | NULL | Address |
| description | TEXT | NULL | Additional information |
| status | EntityStatus | NOT NULL, DEFAULT ACTIVE | Supplier status |
| created_at | TIMESTAMPTZ | NOT NULL | Creation timestamp |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update timestamp |

Rules:

- A supplier can be associated with multiple products.
- A supplier can be referenced by stock movements.
- Inactive suppliers cannot be newly assigned to products or used in new Stock In operations.
- Existing historical relationships must remain intact.
- Physical deletion is allowed only when no products or stock movements reference the supplier.
- Physical deletion must never cascade-delete related records.

## 4.4 products

Stores product information.

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Product identifier |
| name | VARCHAR(200) | NOT NULL | Product name in English |
| name_hy | VARCHAR(200) | NULL | Product name in Armenian |
| name_ru | VARCHAR(200) | NULL | Product name in Russian |
| sku | VARCHAR(100) | UNIQUE ignoring case, NOT NULL | Stock Keeping Unit |
| description | TEXT | NULL | Description in English, at most 2,000 characters (enforced by the API) |
| description_hy | TEXT | NULL | Description in Armenian, same limit |
| description_ru | TEXT | NULL | Description in Russian, same limit |
| category_id | UUID | FK, NOT NULL | Product category |
| supplier_id | UUID | FK, NULL | Default supplier |
| cost_price | NUMERIC(14,2) | NOT NULL | Product cost |
| selling_price | NUMERIC(14,2) | NOT NULL | Selling price |
| minimum_stock | INTEGER | NOT NULL, DEFAULT 0 | Low-stock threshold |
| status | ProductStatus | NOT NULL, DEFAULT ACTIVE | Product status |
| created_at | TIMESTAMPTZ | NOT NULL | Creation timestamp |
| updated_at | TIMESTAMPTZ | NOT NULL | Last update timestamp |
| deleted_at | TIMESTAMPTZ | NULL | Soft deletion timestamp |

Rules:

- SKU must be unique ignoring letter case, across all product records, including soft-deleted products.
- The English name is required; the Armenian and Russian names and all descriptions are optional.
- Product names are not unique in any language.
- A missing translation is stored as NULL, never as a blank string.
- Cost price cannot be negative.
- Selling price cannot be negative.
- Minimum stock cannot be negative.
- Category is required.
- Supplier is optional.
- Product creation must initialize its inventory balance to zero.
- Product creation and inventory balance creation must happen in one transaction.
- Product CRUD must not directly modify inventory quantities.
- Only ACTIVE products can participate in Stock In and Stock Out operations.

### Product Status Behavior

| Status | Behavior |
|---|---|
| ACTIVE | Available for normal operations |
| INACTIVE | Visible for viewing and history, but stock operations prohibited |
| DELETED | Soft-deleted, excluded from normal lists and new operations |

When a product is soft-deleted:

- Set status to DELETED.
- Set deleted_at.
- Preserve the product record.
- Preserve inventory balance.
- Preserve stock movement history.
- Exclude the product from normal product lists and active dashboard statistics.

## 4.5 inventory_balances

Stores the current inventory quantity for each product.

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Balance identifier |
| product_id | UUID | FK, UNIQUE, NOT NULL | Associated product |
| quantity | INTEGER | NOT NULL, DEFAULT 0 | Current stock |
| updated_at | TIMESTAMPTZ | NOT NULL | Last balance update |

Rules:

- Each product must have exactly one inventory balance.
- A new product starts with quantity zero.
- Quantity cannot be negative.
- Quantity must be an integer.
- Balance changes are allowed only through Stock In and Stock Out application operations.
- Every successful balance change must have a corresponding stock movement record.
- Balance updates and movement creation must occur in the same database transaction.

The `product_id` foreign key must not cascade-delete historical inventory data.

## 4.6 stock_movements

Stores inventory movement history.

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Movement identifier |
| product_id | UUID | FK, NOT NULL | Associated product |
| user_id | UUID | FK, NOT NULL | User who performed operation |
| type | StockMovementType | NOT NULL | IN or OUT |
| quantity | INTEGER | NOT NULL | Movement quantity |
| previous_stock | INTEGER | NOT NULL | Balance before operation |
| new_stock | INTEGER | NOT NULL | Balance after operation |
| reason | VARCHAR(50) | NOT NULL | Movement reason |
| supplier_id | UUID | FK, NULL | Supplier for incoming stock |
| reference | VARCHAR(150) | NULL | External reference |
| notes | TEXT | NULL | Additional notes |
| corrects_movement_id | UUID | FK, NULL | Original movement being corrected |
| created_at | TIMESTAMPTZ | NOT NULL | Operation timestamp |

Rules:

- Quantity must be a positive integer.
- Previous stock cannot be negative.
- New stock cannot be negative.
- Every movement must reference an existing product and user.
- Stock In increases inventory.
- Stock Out decreases inventory.
- The recorded previous and new balances must reflect the actual transaction.
- Supplier is optional and primarily relevant to Stock In.
- Movement records are append-only through normal application functionality.
- Existing movement records must not be edited or deleted through regular application endpoints.

### Movement Consistency

For Stock In:

`new_stock = previous_stock + quantity`

For Stock Out:

`new_stock = previous_stock - quantity`

The application must enforce these calculations within the inventory transaction.

A Stock Out operation must be rejected if the resulting balance would be negative.

### Corrective Movements

The `corrects_movement_id` field references another record in the same table.

Rules:

- NULL means the movement is not a correction.
- A correction references the original movement.
- The original movement remains unchanged.
- The correction creates a new stock movement.
- Both movements remain visible in history.
- One original movement can have no more than one direct corrective movement.
- A corrective movement must follow normal stock validation and transaction rules.

A unique partial database index must enforce the one-correction-per-original-movement rule:

```sql
CREATE UNIQUE INDEX
  stock_movements_unique_correction_idx
ON stock_movements (corrects_movement_id)
WHERE corrects_movement_id IS NOT NULL;
```

The application must also validate that a movement cannot correct itself and that correction relationships do not create cycles.

## 4.7 refresh_tokens

Stores refresh token sessions.

| Column | Type | Constraints | Description |
|---|---|---|---|
| id | UUID | PK | Token record identifier |
| user_id | UUID | FK, NOT NULL | Associated user |
| token_hash | VARCHAR(255) | UNIQUE, NOT NULL | Hashed refresh token |
| expires_at | TIMESTAMPTZ | NOT NULL | Expiration timestamp |
| revoked_at | TIMESTAMPTZ | NULL | Revocation timestamp |
| created_at | TIMESTAMPTZ | NOT NULL | Creation timestamp |

Rules:

- Raw refresh tokens must never be stored in the database.
- Only cryptographic hashes are stored.
- Refresh tokens must have expiration dates.
- Revoked tokens cannot be reused.
- Token rotation must revoke the previous token and create a replacement.
- Deactivating a user must revoke all their active refresh sessions.
- Expired and revoked records may be removed through a controlled cleanup process.

---

# 5. Foreign Key Rules

Foreign keys must preserve historical and relational integrity.

| Relationship | Delete Behavior |
|---|---|
| products.category_id → categories.id | RESTRICT |
| products.supplier_id → suppliers.id | RESTRICT |
| inventory_balances.product_id → products.id | RESTRICT |
| stock_movements.product_id → products.id | RESTRICT |
| stock_movements.user_id → users.id | RESTRICT |
| stock_movements.supplier_id → suppliers.id | RESTRICT |
| stock_movements.corrects_movement_id → stock_movements.id | RESTRICT |
| refresh_tokens.user_id → users.id | RESTRICT |

No cascade deletion is allowed for records that participate in inventory history.

Users with historical stock movements must not be physically deleted through normal application functionality. Their accounts should be deactivated instead.

---

# 6. Database Constraints

The database must enforce important integrity rules independently of frontend validation.

## 6.1 Unique Constraints

- users.email
- categories.name
- products.sku
- inventory_balances.product_id
- refresh_tokens.token_hash

Category names and product SKUs are also unique ignoring letter case, through unique indexes on `lower(name)` and `lower(sku)`. Prisma cannot express them, so they are defined only in the migration `case_insensitive_uniqueness`. Values are stored as entered.

The `stock_movements.corrects_movement_id` partial unique index must enforce at most one direct correction per original movement.

Category names are unique in each displayed language. The displayed name is the translation, or the English name when the translation is NULL. `categories` needs these unique indexes:

| Language | Indexed expression |
|---|---|
| English | `lower(name)` |
| Armenian | `lower(COALESCE(name_hy, name))` |
| Russian | `lower(COALESCE(name_ru, name))` |

- An untranslated English name therefore conflicts with another record's identical translation in that language.
- One record may use the same text in several languages.
- Removing a translation fails if the English name is already displayed by another record in that language.
- The same text may appear in different languages on different records if it is never displayed twice in one language.

The translation columns and the Armenian and Russian indexes are added by a new migration.

Product names have no unique index.

### Sorting by Displayed Name

Product lists sorted by name order by `COALESCE(name_hy, name)` for Armenian, `COALESCE(name_ru, name)` for Russian and `name` for English, according to the database collation, with a unique column as the tie-breaker. The sort happens in the database, before pagination.

### Multilingual Data Scope

Only `categories` and `products` have multilingual columns. `users`, `suppliers`, `inventory_balances`, `stock_movements` and `refresh_tokens` have none. Translations are stored in separate nullable columns, not in JSON. Fixed values, such as statuses and movement reasons, are stored as codes and translated by the frontend.

### Migration of Existing Data

- Existing `name` and `description` values become the English values. The new columns start as NULL.
- Existing values that are not in English must be identified and corrected.

## 6.2 Check Constraints

The database must enforce:

**Products**

- cost_price >= 0
- selling_price >= 0
- minimum_stock >= 0

**Inventory Balances**

- quantity >= 0

**Stock Movements**

- quantity > 0
- previous_stock >= 0
- new_stock >= 0

Additional movement consistency checks may be implemented in the database where practical.

## 6.3 Referential Integrity

- Foreign keys must reference existing records.
- Historical stock movements must remain valid.
- Physical deletion must not break historical relationships.
- Related records must not be removed through cascading deletion.

---

# 7. Indexes

Indexes must support common application queries.

Recommended indexes:

| Table | Index | Purpose |
|---|---|---|
| users | email | Login and user lookup |
| users | role | Role filtering |
| users | status | Active user filtering |
| products | sku | SKU lookup |
| products | category_id | Category filtering |
| products | supplier_id | Supplier filtering |
| products | status | Product status filtering |
| products | name | Product search |
| stock_movements | product_id, created_at | Product history |
| stock_movements | user_id, created_at | User activity history |
| stock_movements | type, created_at | Movement filtering |
| stock_movements | supplier_id | Supplier movement lookup |
| inventory_balances | product_id | Product balance lookup |
| refresh_tokens | user_id | User session lookup |
| refresh_tokens | expires_at | Expiration cleanup |

Additional indexes may be introduced after measuring query performance.

---

# 8. Dashboard Data Calculations

Dashboard statistics must be calculated using current product statuses and inventory balances.

Only ACTIVE products are included in active inventory statistics.

## 8.1 Total Products

Count of products where:

`status = ACTIVE`

## 8.2 Total Stock Quantity

Sum of inventory quantities for ACTIVE products.

## 8.3 Low Stock

Count of ACTIVE products where:

- quantity > 0
- quantity <= minimum_stock

## 8.4 Out of Stock

Count of ACTIVE products where:

`quantity = 0`

Out of Stock is a separate metric and must not be included in Low Stock.

## 8.5 Total Inventory Cost Value

Calculated as:

`SUM(cost_price * inventory_quantity)`

Only ACTIVE products are included.

All monetary calculations must preserve exact decimal precision.

---

# 9. Transaction Requirements

Stock operations must be transactional.

## 9.1 Stock In Transaction

1. Verify product existence.
2. Verify product status is ACTIVE.
3. Verify supplier eligibility if a supplier is provided.
4. Lock the product inventory balance.
5. For the reason `INITIAL_STOCK`, verify that the product has no stock movements. The check follows the lock, so that concurrent requests cannot both pass it.
6. Read the current quantity.
7. Calculate the new quantity.
8. Update inventory balance.
9. Insert stock movement history.
10. Commit transaction.

If any step fails, the transaction must roll back.

## 9.2 Stock Out Transaction

1. Verify product existence.
2. Verify product status is ACTIVE.
3. Lock the product inventory balance.
4. Read the current quantity.
5. Verify sufficient stock.
6. Calculate the new quantity.
7. Update inventory balance.
8. Insert stock movement history.
9. Commit transaction.

If insufficient stock exists, the transaction must fail without modifying the database.

## 9.3 Concurrency

Concurrent stock operations must be serialized for the same product balance or use an equivalent atomic database mechanism.

A row-level lock using PostgreSQL `SELECT FOR UPDATE` is an acceptable implementation.

When using Prisma, raw SQL required for row locking must be parameterized and executed inside the same interactive transaction.

---

# 10. Prisma Implementation Notes

Prisma will represent the database schema and generate TypeScript database types.

Implementation requirements:

- Use Prisma models for all application tables.
- Use Prisma enums for predefined status and movement values.
- Use `Decimal` for monetary values.
- Use UUID fields for entity identifiers.
- Use explicit relation definitions.
- Use Prisma migrations for schema changes.
- Keep database-specific constraints in migration SQL when Prisma Schema cannot express them directly.

Examples of database-specific migration requirements:

- Partial unique index for corrective movements.
- Additional CHECK constraints where needed.
- Specialized indexes where required.
- Unique expression indexes for category names (6.1).

The generated Prisma Client must be used for normal database operations.

Raw SQL should be limited to cases where Prisma does not provide the required database functionality, such as row-level locking or sorting by displayed name (6.1). It must be parameterized and stay in repositories.

---

# 11. Data Integrity and Security Rules

The following rules are mandatory:

1. Passwords must be hashed before storage.
2. Refresh tokens must be stored as hashes.
3. Product SKU must remain unique, and category names unique per displayed language.
4. Inventory quantity cannot become negative.
5. Every successful stock operation must create a history record.
6. Inventory balance updates and history insertion must be atomic.
7. Stock history must remain immutable through normal application operations.
8. Products must use soft deletion.
9. Historical foreign key relationships must be preserved.
10. Monetary values must use exact decimal types.
11. All database input must be validated by the backend.
12. Database constraints must protect critical data integrity rules.

---

# 12. Open Implementation Considerations

The following details must be confirmed during implementation:

- Exact Prisma model and relation naming conventions.
- Whether product search requires PostgreSQL full-text search or simple indexed filtering.
- Exact refresh token rotation and reuse-detection strategy.
- Whether additional database-level movement consistency constraints are practical alongside transactional application validation.
- The exact correction workflow and which roles may perform corrections.

These decisions must remain consistent with `requirements.md`, `architecture.md`, and `rbac-permissions.md`.

---

**End of Database Design Document**

**Document:** database-design.md  
**Version:** 1.0  
**Project:** Inventory Management System