# Inventory Management System
## Role-Based Access Control (RBAC) Permissions

**Version:** 1.0  
**Status:** Draft

---

# 1. Overview

## 1.1 Purpose

This document defines the role-based access control (RBAC) model for the Inventory Management System.

The system supports three user roles:

- ADMIN
- MANAGER
- EMPLOYEE

Each role has a predefined set of permissions.

Authorization must always be enforced by the backend. Frontend restrictions are used only to improve the user experience and must never replace backend authorization.

## 1.2 Authorization Principles

The application follows these principles:

1. Every authenticated user has exactly one role.
2. Every protected operation requires authentication.
3. Permissions are determined by the user's current role.
4. Only authorized users can execute restricted operations.
5. Inactive users cannot access protected functionality.
6. Role changes must take effect on subsequent protected requests.
7. Deactivating a user must revoke their active refresh sessions.
8. Public user registration is not supported.
9. Only Admin can create users and assign roles.
10. Critical business rules must be enforced independently of role permissions.

---

# 2. Role Definitions

## 2.1 ADMIN

Admin has full administrative access to the application.

Responsibilities:

- Manage users.
- Assign user roles.
- Activate and deactivate user accounts.
- Manage products.
- Manage categories and suppliers.
- Perform stock operations.
- View stock history.
- Correct stock movements.
- Access dashboard statistics.
- Perform administrative deletion of unused categories and suppliers.

Admin must not be able to deactivate or remove the last active Admin account.

## 2.2 MANAGER

Manager is responsible for day-to-day inventory management.

Responsibilities:

- View dashboard information.
- Manage products.
- Manage categories.
- Manage suppliers.
- Perform stock operations.
- View inventory balances.
- View stock movement history.

Manager cannot:

- Create or manage user accounts.
- Assign roles.
- Perform corrective stock movements.
- Physically delete categories or suppliers.

## 2.3 EMPLOYEE

Employee performs operational inventory tasks.

Responsibilities:

- View dashboard information.
- View products.
- View categories.
- View suppliers.
- View inventory balances.
- Perform Stock In operations.
- Perform Stock Out operations.
- View stock movement history.

Employee cannot:

- Create, edit, deactivate, or delete products.
- Create or modify categories.
- Create or modify suppliers.
- Manage users.
- Change user roles.
- Perform corrective stock movements.

---

# 3. Permission Matrix

Legend:

- FULL — Full access to the specified operations.
- READ — Read-only access.
- CREATE / EDIT — Create and update access.
- STOCK OPERATIONS — Permission to perform Stock In and Stock Out.
- CORRECTION — Permission to create corrective movements.
- DELETE — Physical deletion where explicitly allowed.
- NO ACCESS — Operation is prohibited.

| Module / Operation | ADMIN | MANAGER | EMPLOYEE |
|---|---|---|---|
| Dashboard | FULL | FULL | FULL |
| View Products | READ | READ | READ |
| Create Products | YES | YES | NO |
| Edit Products | YES | YES | NO |
| Deactivate Products | YES | YES | NO |
| Reactivate Products | YES | YES | NO |
| Soft Delete Products | YES | YES | NO |
| View Categories | READ | READ | READ |
| Create Categories | YES | YES | NO |
| Edit Categories | YES | YES | NO |
| Deactivate Categories | YES | YES | NO |
| Reactivate Categories | YES | YES | NO |
| Physically Delete Categories | YES | NO | NO |
| View Suppliers | READ | READ | READ |
| Create Suppliers | YES | YES | NO |
| Edit Suppliers | YES | YES | NO |
| Deactivate Suppliers | YES | YES | NO |
| Reactivate Suppliers | YES | YES | NO |
| Physically Delete Suppliers | YES | NO | NO |
| View Inventory Balances | READ | READ | READ |
| Stock In | YES | YES | YES |
| Stock Out | YES | YES | YES |
| View Stock History | READ | READ | READ |
| Correct Stock Movements | YES | NO | NO |
| View Users | YES | NO | NO |
| Create Users | YES | NO | NO |
| Edit Users | YES | NO | NO |
| Assign User Roles | YES | NO | NO |
| Activate Users | YES | NO | NO |
| Deactivate Users | YES | NO | NO |
| Reset User Passwords | YES | NO | NO |

---

# 4. Detailed Module Permissions

## 4.1 Dashboard

All authenticated users can access the dashboard.

Permissions:

- View total active products.
- View total stock quantity.
- View low-stock products.
- View out-of-stock products.
- View total inventory cost value.
- View recent stock movements.
- View stock statistics.

Dashboard data must follow the calculation rules defined in `requirements.md`.

## 4.2 Products

### Admin

Can:

- View products.
- Create products.
- Edit products.
- Deactivate products.
- Reactivate products.
- Soft-delete products.

### Manager

Can:

- View products.
- Create products.
- Edit products.
- Deactivate products.
- Reactivate products.
- Soft-delete products.

### Employee

Can:

- View products.
- View product details.
- View product inventory quantities.

Cannot modify product information or status.

### Product Restrictions

- Soft-deleted products cannot participate in new stock operations.
- Inactive products cannot participate in new stock operations.
- Product CRUD must never directly change inventory quantities.
- Reactivation does not restore or modify inventory quantities.

## 4.3 Categories

### Admin

Can:

- View categories.
- Create categories.
- Edit categories.
- Deactivate categories.
- Reactivate categories.
- Physically delete unused categories.

### Manager

Can:

- View categories.
- Create categories.
- Edit categories.
- Deactivate categories.
- Reactivate categories.

Cannot physically delete categories.

### Employee

Can only view categories.

### Category Restrictions

- Inactive categories cannot be newly assigned to new or existing products. Products that already reference them keep the reference.
- Existing product relationships must remain intact.
- Physical deletion is allowed only when no products reference the category.
- No cascading deletion is allowed.

## 4.4 Suppliers

### Admin

Can:

- View suppliers.
- Create suppliers.
- Edit suppliers.
- Deactivate suppliers.
- Reactivate suppliers.
- Physically delete unused suppliers.

### Manager

Can:

- View suppliers.
- Create suppliers.
- Edit suppliers.
- Deactivate suppliers.
- Reactivate suppliers.

Cannot physically delete suppliers.

### Employee

Can only view suppliers.

### Supplier Restrictions

- Inactive suppliers cannot be newly assigned to new or existing products. Products that already reference them keep the reference.
- Inactive suppliers cannot be used in new Stock In operations.
- Existing historical relationships must remain intact.
- Physical deletion is allowed only when no products or stock movements reference the supplier.
- No cascading deletion is allowed.

## 4.5 Stock Operations

All three roles can perform Stock In and Stock Out.

### Admin

Can:

- Perform Stock In.
- Perform Stock Out.
- View all stock movements.
- Create corrective movements.

### Manager

Can:

- Perform Stock In.
- Perform Stock Out.
- View all stock movements.

Cannot create corrective movements.

### Employee

Can:

- Perform Stock In.
- Perform Stock Out.
- View all stock movements.

Cannot create corrective movements.

### Stock Operation Restrictions

- Product must be ACTIVE.
- Quantity must be a positive integer.
- Stock Out cannot exceed available inventory.
- Every successful operation must update the inventory balance and create a history record in the same database transaction.
- Stock history cannot be edited or deleted through normal application functionality.

## 4.6 Stock Movement Corrections

Only Admin can create corrective stock movements.

A correction:

- References an existing original movement.
- Creates a new movement.
- Never modifies the original record.
- Must follow normal inventory transaction rules.
- Must not create negative stock.
- Can be performed only once per original movement.

Managers and Employees can view correction records as part of stock history but cannot create them.

## 4.7 User Management

Only Admin can manage users.

Admin can:

- View users.
- Create users.
- Edit user information.
- Assign roles.
- Activate accounts.
- Deactivate accounts.
- Reset user passwords.

Manager and Employee have no access to user management endpoints.

### User Management Restrictions

- Public registration is disabled.
- Only Admin can create new accounts.
- Only Admin can assign roles.
- Users cannot assign roles to themselves.
- Deactivated users cannot authenticate or access protected functionality.
- Deactivation must revoke all active refresh sessions.
- The last active Admin cannot be deactivated.
- An Admin cannot deactivate their own account.
- Resetting a password must revoke all active refresh sessions of that user.

---

# 5. Backend Authorization Implementation

## 5.1 Authentication Middleware

Authentication middleware must:

1. Read the access token from the Authorization header.
2. Verify the JWT signature and expiration.
3. Identify the user.
4. Retrieve or verify the user's current account status and role.
5. Reject inactive users.
6. Attach the authenticated user context to the request.

## 5.2 Authorization Middleware

Authorization middleware checks whether the authenticated user has permission to access the requested operation.

Example:

```typescript
authorizeRoles("ADMIN");
```

Multiple roles may be permitted:

```typescript
authorizeRoles("ADMIN", "MANAGER");
```

## 5.3 Authorization Example

```typescript
router.post(
  "/",
  authenticate,
  authorizeRoles("ADMIN", "MANAGER"),
  validate(createProductSchema),
  createProductController
);
```

For Stock In:

```typescript
router.post(
  "/in",
  authenticate,
  authorizeRoles("ADMIN", "MANAGER", "EMPLOYEE"),
  validate(stockInSchema),
  stockInController
);
```

For corrective movements:

```typescript
router.post(
  "/history/:id/correction",
  authenticate,
  authorizeRoles("ADMIN"),
  validate(stockCorrectionSchema),
  createStockCorrectionController
);
```

These examples illustrate the authorization flow. Actual implementation must follow the project's established middleware and validation conventions.

---

# 6. User Status and Role Changes

## 6.1 Role Changes

When Admin changes a user's role:

- The updated role must be stored in the database.
- Subsequent protected requests must use the updated role.
- Authorization must not rely exclusively on an old role embedded in an access token.

## 6.2 User Deactivation

When Admin deactivates a user:

- The user's status becomes INACTIVE.
- All active refresh sessions are revoked.
- Subsequent protected requests must be rejected.
- The user must not be able to obtain new access tokens.

## 6.3 User Reactivation

When Admin reactivates a user:

- The user's status becomes ACTIVE.
- Previous revoked refresh tokens must remain revoked.
- The user must authenticate again.

---

# 7. Last Active Admin Protection

The system must always have at least one active Admin account.

The following operations must be rejected if they would leave the system without an active Admin:

- Deactivating the last active Admin.
- Changing the last active Admin's role to Manager or Employee.

The rule must be enforced on the backend.

The check and corresponding update must be protected against concurrent requests using an appropriate database transaction and locking strategy.

The initial Admin account must be created through the controlled seed or initial setup process.

---

# 8. Frontend Authorization

The frontend may use the authenticated user's role to control navigation and UI visibility.

Examples:

- Admin sees User Management.
- Manager sees product, category, supplier, and stock management actions.
- Employee sees operational inventory actions but not management actions.
- Only Admin sees the stock correction action.

However:

- Hiding a button is not authorization.
- Protected routes must still be enforced by the backend.
- Direct API requests must be rejected if the user lacks permission.
- Frontend role information must be refreshed after authentication and role changes.

---

# 9. Security Requirements

The RBAC implementation must satisfy the following:

1. Deny access by default.
2. Require authentication for all protected endpoints.
3. Enforce permissions on the backend.
4. Verify current user status.
5. Verify current user role.
6. Never trust frontend-provided role information.
7. Prevent privilege escalation.
8. Prevent users from assigning themselves elevated roles.
9. Revoke refresh sessions after deactivation.
10. Protect the last active Admin account.
11. Return `401 Unauthorized` for unauthenticated requests.
12. Return `403 Forbidden` for authenticated users without sufficient permissions.

---

# 10. Authorization Testing

Automated tests must verify the following scenarios:

## Admin

- Can create, edit, deactivate, and delete products according to the defined rules.
- Can manage categories and suppliers.
- Can physically delete unused categories and suppliers.
- Can perform Stock In and Stock Out.
- Can create corrective stock movements.
- Can manage users and assign roles.
- Cannot deactivate the last active Admin.

## Manager

- Can create and edit products.
- Can deactivate and reactivate products.
- Can soft-delete products.
- Can create and edit categories and suppliers.
- Can perform Stock In and Stock Out.
- Can view stock history.
- Cannot physically delete categories or suppliers.
- Cannot create corrective stock movements.
- Cannot access user management.

## Employee

- Can view dashboard information.
- Can view products, categories, suppliers, and inventory balances.
- Can perform Stock In and Stock Out.
- Can view stock history.
- Cannot create, edit, deactivate, or delete products.
- Cannot modify categories or suppliers.
- Cannot create corrective stock movements.
- Cannot access user management.

## Authentication and Security

- Unauthenticated users cannot access protected endpoints.
- Inactive users cannot access protected endpoints.
- Role changes take effect on subsequent requests.
- Deactivated users' refresh sessions are revoked.
- Users cannot elevate their own privileges.
- Direct API requests cannot bypass authorization middleware.

---

# 11. Final Authorization Rules

The following rules are mandatory:

1. Admin has full administrative access, subject to system integrity restrictions.
2. Manager manages day-to-day inventory but cannot manage users or perform administrative corrections.
3. Employee performs operational stock tasks and has read-only access to master data.
4. Only Admin can manage users and assign roles.
5. Only Admin can physically delete unused categories and suppliers.
6. Only Admin can create corrective stock movements.
7. All roles can perform Stock In and Stock Out.
8. All roles can view stock history.
9. No role can bypass inventory validation or database integrity rules.
10. The system must always retain at least one active Admin.

---

**End of RBAC Permissions Document**

**Document:** rbac-permissions.md  
**Version:** 1.0  
**Project:** Inventory Management System