# Inventory Management System
## Software Requirements Specification (SRS)

**Version:** 1.1  
**Status:** Draft  
**Project Type:** Full Stack Web Application  
**Currency:** AMD

---

# 1. Project Overview

## 1.1 Purpose

Inventory Management System (IMS) is a web-based application designed to manage inventory operations for a single warehouse.

The system allows authorized users to manage products, categories, suppliers, monitor stock levels, record incoming and outgoing inventory movements, and review historical warehouse operations.

The primary goal is to provide accurate inventory tracking, maintain data integrity, and simplify warehouse management processes.

## 1.2 Target Users

The application is intended for:

- Business owners.
- Warehouse managers.
- Warehouse employees.
- Inventory administrators.

## 1.3 Project Goals

The system must provide:

- Centralized product management.
- Accurate inventory tracking.
- Stock In and Stock Out operations.
- Complete inventory movement history.
- Role-Based Access Control.
- Dashboard with inventory statistics.
- Secure user authentication.
- Reliable data management.

---

# 2. Project Scope

## 2.1 Included Features

The initial version (MVP) includes:

1. Authentication and Authorization.
2. Dashboard.
3. Products Management.
4. Categories Management.
5. Suppliers Management.
6. Stock Management.
7. Stock History.
8. User Management.

## 2.2 Out of Scope

The following features are not included in the initial version:

- Multiple warehouse management.
- Warehouse-to-warehouse transfers.
- Barcode and QR code scanning.
- Purchase order management.
- Sales order management.
- Customer management.
- Accounting and invoicing.
- Multi-currency support.
- Mobile application.
- External ERP integrations.

These features may be considered for future versions.

## 2.3 Warehouse Configuration

The system operates with a single warehouse.

All products and inventory balances belong to this warehouse.

Each product has one current inventory balance.

The system does not support warehouse transfers or independent stock balances across multiple locations.

## 2.4 Currency

The system uses AMD (Armenian Dram) as its only currency.

All product cost prices and selling prices are stored and displayed in AMD.

Multi-currency conversion is not supported.

Monetary values must use an exact decimal representation. PostgreSQL `NUMERIC(14, 2)` is recommended for storing product prices.

Floating-point data types must not be used for monetary values.

---

# 3. User Roles and Permissions

The system implements Role-Based Access Control (RBAC).

Three roles are supported:

- Admin
- Manager
- Employee

## 3.1 Admin

Admin has full administrative access.

Permissions:

- View Dashboard.
- View Products.
- Create Products.
- Edit Products.
- Delete Products (soft delete).
- Manage Categories.
- Manage Suppliers.
- Perform Stock In operations.
- Perform Stock Out operations.
- View Stock History.
- View Users.
- Create Users.
- Edit Users.
- Change User Roles.
- Activate and Deactivate Users.

## 3.2 Manager

Manager has operational management access.

Permissions:

- View Dashboard.
- View Products.
- Create Products.
- Edit Products.
- Delete Products (soft delete).
- View Categories.
- Create Categories.
- Edit Categories.
- Deactivate Categories.
- Reactivate Categories.
- View Suppliers.
- Create Suppliers.
- Edit Suppliers.
- Deactivate Suppliers.
- Reactivate Suppliers.
- Perform Stock In operations.
- Perform Stock Out operations.
- View Stock History.

Manager cannot:

- Manage Users.
- Change User Roles.
- Deactivate Admin accounts.
- Physically delete Categories or Suppliers.

## 3.3 Employee

Employee has limited operational access.

Permissions:

- View Dashboard.
- View Products.
- View Categories.
- View Suppliers.
- Perform Stock In operations.
- Perform Stock Out operations.
- View Stock History.

Employee cannot:

- Create, edit, or delete Products.
- Manage Categories.
- Manage Suppliers.
- Manage Users.
- Change User Roles.

## 3.4 Permission Matrix

| Feature | Admin | Manager | Employee |
|---|---|---|---|
| Dashboard | Read | Read | Read |
| Products | Full | Create/Edit/Delete/Read | Read |
| Categories | Full | Create/Edit/Read | Read |
| Suppliers | Full | Create/Edit/Read | Read |
| Stock In | Yes | Yes | Yes |
| Stock Out | Yes | Yes | Yes |
| Stock History | Read | Read | Read |
| User Management | Full | No | No |

All permissions must be enforced on the Backend.

Frontend visibility restrictions alone are not sufficient for authorization.

## 3.5 User Account Creation Rules

Public registration is disabled.

Only Admin can create new user accounts.

The first Admin account must be created through an initial database seed or setup procedure.

When creating a user, Admin can assign one of the supported roles:

- Admin.
- Manager.
- Employee.

Users cannot choose or assign their own roles.

The application must not expose a public endpoint for user registration.

---

# 4. Functional Requirements

## 4.1 Authentication

The system must provide secure authentication and session management.

### Features

- User Login.
- User Logout.
- Current User Information.
- Access Token Management.
- Refresh Token Management.
- Protected API Endpoints.
- Role-Based Authorization.

### Requirements

1. Users must authenticate before accessing protected application features.
2. Email addresses must be unique.
3. Passwords must be securely hashed before storage.
4. Passwords must never be returned in API responses.
5. Access tokens must have a limited lifetime.
6. Refresh tokens must support session renewal and revocation.
7. Logout must revoke the current refresh session.
8. Deactivated users must not be able to authenticate.
9. Authorization must be checked on every protected Backend endpoint.
10. Users must not be able to modify their own roles.
11. Public registration must be disabled.
12. Only Admin can create new user accounts.
13. The first Admin account must be created through an initial database seed or setup procedure.
14. Admin can assign Admin, Manager, or Employee roles when creating or managing users.
15. When a user is deactivated, all their active refresh sessions must be revoked.
16. Changes to user roles and account status must take effect immediately for subsequent protected requests.

## 4.2 Dashboard

The Dashboard provides an overview of warehouse activity.

### Required Statistics

- Total Products.
- Total Categories.
- Total Suppliers.
- Total Stock Quantity.
- Low Stock Products.
- Out of Stock Products.
- Total Inventory Cost Value.

### Additional Information

- Recent Stock Movements.
- Stock In Statistics.
- Stock Out Statistics.
- Low Stock Products List.
- Out of Stock Products List.

### Requirements

1. Dashboard statistics must be calculated using current database information.
2. Inactive and soft-deleted products must not be included in active inventory statistics. This does not apply to Recent Stock Movements and Stock In/Out Statistics, which report movement history.
3. Stock quantities must reflect current inventory balances.
4. Dashboard information must be available to all authenticated roles.
5. Dashboard data must not allow users to modify inventory.

### Dashboard Calculation Rules

1. Total Products represents the number of ACTIVE products.
2. Total Stock Quantity represents the sum of current inventory balances for ACTIVE products.
3. Low Stock Products are ACTIVE products with a current quantity greater than zero and less than or equal to their minimum stock level.
4. Out of Stock Products are ACTIVE products with a current quantity equal to zero.
5. Out of Stock is treated as a separate stock status and is not included in Low Stock Products.
6. Total Inventory Cost Value is calculated as the sum of `cost_price × current_quantity` for ACTIVE products.
7. Total Categories is the number of ACTIVE categories.
8. Total Suppliers is the number of ACTIVE suppliers.
9. The Low Stock Products List contains the products defined in rule 3, lowest quantity first.
10. The Out of Stock Products List contains the products defined in rule 4.
11. Both product lists are paginated, with at most 100 products per page.
12. Recent Stock Movements are shown newest first, at most 100 at a time. They include corrective movements and the movements of INACTIVE and SOFT DELETED products, as Stock History does.
13. Stock In and Stock Out Statistics are the total units moved in each direction, not the number of movements.
14. The statistics include corrective movements and the movements of INACTIVE and SOFT DELETED products, so that the totals match Stock History. A corrected Stock In of 100 therefore counts as 100 in and 100 out.
15. The statistics period is made of UTC calendar days, both ends included. A missing start date defaults to the first day of the current UTC month, and a missing end date to its last day, each independently. A start date later than the end date is rejected.

## 4.3 Products Management

The system must provide complete product management functionality.

### Product Fields

- ID.
- Name (English).
- Name (Armenian, optional).
- Name (Russian, optional).
- SKU.
- Description (English, optional).
- Description (Armenian, optional).
- Description (Russian, optional).
- Category.
- Supplier.
- Cost Price.
- Selling Price.
- Minimum Stock.
- Status.
- Created At.
- Updated At.
- Deleted At.

### Features

- Create Product.
- View Products.
- View Product Details.
- Update Product.
- Delete Product.
- Search Products.
- Filter Products.
- Sort Products.
- Paginate Products.

### Requirements

1. The English product name is required. Armenian and Russian names are optional.
2. SKU is required and must be unique ignoring letter case.
3. SKU must be validated on the Backend.
4. Cost Price cannot be negative.
5. Selling Price cannot be negative.
6. Minimum Stock cannot be negative.
7. Every product must belong to a category.
8. Supplier is optional.
9. Product status must support ACTIVE and INACTIVE.
10. Inventory quantity cannot be modified through Product CRUD.
11. Product deletion must use Soft Delete.
12. Products with historical inventory movements must retain their historical references.
13. Soft-deleted products must not be available for new stock operations.
14. Active products can participate in Stock In and Stock Out operations.
15. Inactive products cannot participate in new stock operations.
16. Inactive products remain available for viewing and historical reporting.
17. Soft-deleted products must be excluded from regular product lists and active inventory statistics.
18. Existing inventory movements and historical references must remain available after product soft deletion.
19. All product descriptions are optional, each at most 2,000 characters.
20. A soft-deleted product is reported as not found and is not included in product counts.
21. A product's supplier can be removed.
22. A product keeps a category or supplier that was deactivated after it was assigned, and can still be edited.
23. Product lists show the newest first by default, with at most 100 products per page.
24. Product names need not be unique in any language. Products are distinguished by SKU.
25. Product search matches the name in all supported languages, whatever the selected language, or the SKU.
26. Sorting by product name uses the name as displayed in the selected language, including the English fallback (9.6).

### Product Status Rules

Products support three states:

**ACTIVE**

- The product is available for normal inventory operations.
- The product appears in regular product lists.
- The product is included in active inventory statistics.

**INACTIVE**

- The product is retained in the system.
- The product cannot participate in new Stock In or Stock Out operations.
- The product remains available for viewing and historical reporting.
- The product is excluded from active inventory statistics.

**SOFT DELETED**

- The product is excluded from regular application lists.
- The product cannot participate in new inventory operations.
- The product's historical records and relationships are preserved.
- The product record is not physically removed from the database.

Only ACTIVE products can be used in new inventory operations.

Soft deletion must be performed without physically removing the product record from the database.

### Inventory Information

Product details must display:

- Current Stock Quantity.
- Minimum Stock Level.
- Stock Status.
- Recent Inventory Movements.

Stock Status:

- In Stock.
- Low Stock.
- Out of Stock.

Stock Status Rules:

- In Stock: Current Quantity is greater than Minimum Stock.
- Low Stock: Current Quantity is greater than zero and less than or equal to Minimum Stock.
- Out of Stock: Current Quantity equals zero.

Out of Stock is a separate status and takes priority over Low Stock.

## 4.4 Categories Management

The system must allow authorized users to manage product categories.

### Category Fields

- ID.
- Name (English).
- Name (Armenian, optional).
- Name (Russian, optional).
- Description (English, optional).
- Description (Armenian, optional).
- Description (Russian, optional).
- Status.
- Created At.
- Updated At.

### Features

- Create Category.
- View Categories.
- Update Category.
- Deactivate Category.
- Reactivate Category.
- Delete Category (where permitted).

### Requirements

1. The English category name is required. Armenian and Russian names are optional.
2. Category names must be unique ignoring letter case in each supported language, comparing the names as displayed, including the English fallback (9.6).
3. A category cannot be physically deleted while products reference it.
4. Categories referenced by historical records must not be physically deleted.
5. Deactivated categories cannot be newly assigned to new or existing products.
6. Existing products must retain their category references when a category is deactivated.
7. Physical deletion is allowed only when no products or historical records reference the category.
8. Physical deletion must never cause cascading deletion of related products or historical records.
9. All category descriptions are optional.
10. Category search matches the name in all supported languages, whatever the selected language.

### Category Status Rules

Categories support two states:

- ACTIVE.
- INACTIVE.

An INACTIVE category cannot be assigned to new products or newly selected when updating an existing product.

Existing products retain their category references after deactivation.

Only Admin can physically delete categories, and only when no related records exist.

## 4.5 Suppliers Management

The system must provide supplier management functionality.

### Supplier Fields

- ID.
- Name.
- Contact Person.
- Email.
- Phone.
- Address.
- Description.
- Status.
- Created At.
- Updated At.

### Features

- Create Supplier.
- View Suppliers.
- View Supplier Details.
- Update Supplier.
- Deactivate Supplier.
- Reactivate Supplier.
- Delete Supplier (where permitted).
- Search Suppliers.

### Requirements

1. Supplier name is required.
2. Email and phone are optional.
3. Supplier information must be validated.
4. Suppliers referenced by products or historical inventory movements must retain their historical references.
5. Deactivated suppliers cannot be newly assigned to new or existing products.
6. Deactivating a supplier must not modify existing inventory records.
7. Existing products must retain their supplier references when a supplier is deactivated.
8. Physical deletion is allowed only when no products or historical records reference the supplier.
9. Physical deletion must never cause cascading deletion of related products or historical records.

### Supplier Status Rules

Suppliers support two states:

- ACTIVE.
- INACTIVE.

An INACTIVE supplier cannot be assigned to new products or newly selected when updating an existing product.

Existing products retain their supplier references after deactivation.

Only Admin can physically delete suppliers, and only when no related records exist.

## 4.6 Stock Management

Stock Management is responsible for recording inventory movements and maintaining accurate stock balances.

The system supports two operation types:

- Stock In.
- Stock Out.

### 4.6.1 Stock In

Stock In increases the current inventory balance.

Required fields:

- Product.
- Quantity.
- Reason.

Optional fields:

- Supplier.
- Reference.
- Notes.

Supported reasons:

- Purchase.
- Customer Return.
- Initial Stock.
- Manual Addition.
- Other.

Requirements:

1. Quantity must be a positive integer.
2. The selected product must be ACTIVE.
3. The operation must be recorded in Stock History.
4. Current inventory balance must increase by the submitted quantity.
5. The authenticated user must be recorded as the operation performer.
6. If a supplier is provided, it must exist and be ACTIVE.
7. A supplier may be provided with any reason, and need not be the product's supplier.

### 4.6.2 Stock Out

Stock Out decreases the current inventory balance.

Required fields:

- Product.
- Quantity.
- Reason.

Optional fields:

- Reference.
- Notes.

Supported reasons:

- Damaged.
- Expired.
- Lost.
- Internal Use.
- Other.

Requirements:

1. Quantity must be a positive integer.
2. The selected product must be ACTIVE.
3. The requested quantity cannot exceed available stock.
4. The operation must be recorded in Stock History.
5. Current inventory balance must decrease by the submitted quantity.
6. The authenticated user must be recorded as the operation performer.
7. Inventory quantity must never become negative.

### 4.6.3 Initial Stock

Products are created with an initial inventory balance of zero.

Initial inventory must be added through a Stock In operation using the reason Initial Stock.

This ensures that initial quantities are also recorded in inventory history.

The reason Initial Stock is allowed only while the product has no stock movements of any kind.

### 4.6.4 Transaction Integrity

Stock operations must be executed atomically.

The following actions must belong to one database transaction:

1. Validate product availability.
2. Read and lock the current inventory balance.
3. Validate available quantity for Stock Out.
4. Update the inventory balance.
5. Create the inventory movement record.

If any operation fails, the entire transaction must be rolled back.

Concurrent stock operations must not produce incorrect balances or negative inventory.

### 4.6.5 Inventory Corrections

Historical stock movements must not be directly edited or deleted through normal application functionality.

Incorrect operations must be corrected through new compensating stock movements.

Examples:

- An incorrect Stock In operation must be corrected through a compensating Stock Out operation.
- An incorrect Stock Out operation must be corrected through a compensating Stock In operation.

Requirements:

1. The original stock movement must remain unchanged.
2. A correction must create a new stock movement record.
3. The corrective movement must reference the original movement through `corrects_movement_id`.
4. A stock movement can be corrected only once.
5. The corrective movement must follow all normal stock validation and transaction rules.
6. The correction must not result in a negative inventory balance.
7. Both original and corrective movements must remain visible in Stock History.
8. The relationship between the original and corrective movements must be accessible when viewing movement details.
9. The database must enforce the integrity of the correction relationship.

## 4.7 Stock History

The system must maintain a complete history of inventory movements.

### Movement Fields

- ID.
- Product ID.
- User ID.
- Movement Type.
- Quantity.
- Previous Stock.
- New Stock.
- Reason.
- Supplier (optional).
- Reference (optional).
- Notes (optional).
- Corrects Movement ID (optional).
- Created At.

### Features

- View Stock History.
- View Movement Details.
- Filter by Product.
- Filter by SKU.
- Filter by Movement Type.
- Filter by User.
- Filter by Date Range.
- Sort by date in descending order (newest first).
- Pagination.

### Requirements

1. Every successful stock operation must create a history record.
2. Each movement must identify the user who performed it.
3. Each movement must store the previous and resulting stock quantities.
4. Historical movements must be immutable through normal application operations.
5. Historical records must remain available after product soft deletion.
6. Failed stock operations must not create successful movement records.
7. History must support filtering and pagination.
8. Corrective movements must reference the original movement when applicable.
9. Each original movement can have no more than one direct corrective movement.

## 4.8 User Management

User Management is accessible only to Admin.

### User Fields

- ID.
- First Name.
- Last Name.
- Email.
- Password Hash.
- Role.
- Status.
- Created At.
- Updated At.

### Features

- View Users.
- View User Details.
- Create User.
- Update User.
- Change User Role.
- Activate User.
- Deactivate User.
- Initiate Password Reset.

### Requirements

1. Only Admin can manage users.
2. User email must be unique.
3. Passwords must be securely hashed.
4. Admin can assign Admin, Manager, or Employee roles.
5. Users cannot modify their own roles.
6. The system must prevent deactivation or removal of the last active Admin.
7. Deactivated users must lose access to protected application functionality.
8. Historical stock movements must retain the identity of their original performers.
9. Public user registration is disabled.
10. Only Admin can create user accounts.
11. The initial Admin account must be created through the initial setup procedure.
12. Deactivating a user must revoke all their active refresh sessions.
13. An Admin cannot deactivate their own account.
14. A password reset is performed by an Admin, who sets the new password; it revokes all the user's active refresh sessions.

---

# 5. Business Rules

The following rules apply across the entire system.

**BR-01:** The system operates with one warehouse.

**BR-02:** Every product has one current inventory balance.

**BR-03:** New products start with zero inventory.

**BR-04:** Inventory changes only through Stock In and Stock Out operations.

**BR-05:** Inventory quantity must never be negative.

**BR-06:** Every successful stock operation must create a corresponding history record.

**BR-07:** Stock balance updates and history creation must be atomic.

**BR-08:** Historical stock movements cannot be edited or deleted through normal application functionality.

**BR-09:** Inventory corrections must be performed through compensating movements.

**BR-10:** Product SKU must be unique ignoring letter case.

**BR-11:** Soft-deleted products cannot participate in new stock operations.

**BR-12:** All monetary values use AMD.

**BR-13:** Only Admin can manage user accounts and roles.

**BR-14:** Public registration is disabled.

**BR-15:** The first Admin account must be created through an initial setup procedure.

**BR-16:** Backend authorization is mandatory for all protected operations.

**BR-17:** Category and supplier references must not be destroyed when historical data depends on them.

**BR-18:** Inactive products cannot participate in new stock operations.

**BR-19:** Inactive categories and suppliers cannot be newly assigned to new or existing products. Products that already reference them keep the reference.

**BR-20:** Soft-deleted products must retain their historical records and relationships.

**BR-21:** Every corrective stock movement must reference its original movement.

**BR-22:** A stock movement can have no more than one direct corrective movement.

**BR-23:** Deactivating a user must revoke all active refresh sessions belonging to that user.

**BR-24:** Category names must be unique ignoring letter case in each supported language, as displayed, including the English fallback. Product names need not be unique.

---

# 6. Data Requirements

The application must maintain the following primary data entities:

- Users.
- Categories.
- Suppliers.
- Products.
- Inventory Balances.
- Stock Movements.
- Refresh Tokens.

## 6.1 Data Integrity

The database must enforce:

- Primary Key constraints.
- Foreign Key constraints.
- Unique constraints.
- Not Null constraints where appropriate.
- Check constraints for numeric values.
- Appropriate indexes for frequently queried fields.
- Referential integrity for historical records.
- Integrity of corrective stock movement relationships.

## 6.2 Data Consistency

1. Related records must maintain valid relationships.
2. Inventory balances must remain consistent with successful stock movements.
3. Deleted or deactivated entities must not cause historical data loss.
4. Database transactions must protect critical inventory operations.
5. Stock movement records must preserve previous and resulting quantities.
6. Corrective movement references must point to valid original movements.

## 6.3 Monetary Data

All monetary values must use PostgreSQL `NUMERIC(14, 2)` or an equivalent exact decimal representation.

Floating-point data types must not be used for monetary values.

The application must preserve decimal precision during calculations and storage.

Detailed database structure and relationships are defined in `database-design.md`.

---

# 7. Authentication and Authorization Requirements

The system must use secure authentication and server-side authorization.

## 7.1 Authentication

- Access tokens must be short-lived.
- Refresh tokens must support session renewal.
- Refresh tokens must be securely stored.
- Refresh token revocation must be supported.
- Passwords must never be stored in plain text.
- Public registration must be disabled.
- User accounts must be created by Admin.
- The first Admin must be created through the initial setup procedure.
- Deactivated users must not be able to authenticate.
- Deactivating a user must revoke their active refresh sessions.

## 7.2 Authorization

- RBAC must be implemented on the Backend.
- Each protected endpoint must verify the user's permissions.
- Unauthorized requests must return appropriate HTTP status codes.
- Role changes and account deactivation must take effect without requiring the expiration of an existing access token.
- Users must not be able to modify their own roles.
- Only Admin can manage user accounts and roles.

Detailed authentication architecture will be defined in `architecture.md`.

---

# 8. Validation and Error Handling

## 8.1 Input Validation

All incoming data must be validated on the Backend.

Validation must cover:

- Required fields.
- Data types.
- String lengths.
- Email formats.
- Numeric ranges.
- UUID formats.
- Enum values.
- Related entity existence.
- Business rules.
- Product and category status.
- Supplier status.
- Stock availability.
- Corrective movement references.

Frontend validation is intended to improve user experience but does not replace Backend validation.

## 8.2 Error Handling

The API must return consistent error responses.

Expected error categories:

- Validation Error.
- Authentication Error.
- Authorization Error.
- Resource Not Found.
- Duplicate Resource.
- Insufficient Stock.
- Business Rule Violation.
- Invalid Stock Correction.
- Internal Server Error.

A duplicate resource error identifies the conflicting field.

Error responses must not expose sensitive implementation details.

---

# 9. Non-Functional Requirements

## 9.1 Performance

- List endpoints must support pagination.
- Frequently queried fields must be indexed appropriately.
- Dashboard queries should avoid unnecessary database requests.
- API responses must contain only required information.

## 9.2 Security

- Password hashing.
- JWT authentication.
- Secure refresh token handling.
- Server-side RBAC.
- Input validation.
- Secure database access.
- Environment-based configuration.
- Protection against common web vulnerabilities.
- Secure session revocation.
- Protection against unauthorized account creation.

## 9.3 Maintainability

- Modular application architecture.
- Separation of responsibilities.
- Reusable components.
- TypeScript strict mode.
- Consistent naming conventions.
- Centralized error handling.
- Documented API contracts.

## 9.4 Reliability

- Database transactions for critical operations.
- Data integrity constraints.
- Predictable error handling.
- No negative inventory balances.
- Reliable inventory history.
- Atomic corrective stock operations.

## 9.5 Usability

- Responsive interface.
- Consistent navigation.
- Signed-in pages share one layout with a header, a user menu and the main navigation.
- The navigation is a collapsible sidebar on wide screens and a drawer on smaller ones. It offers User Management to Admin only.
- Clear validation messages.
- Loading states.
- Empty states.
- Error states.
- Confirmation dialogs for destructive actions.

## 9.6 Localization

- The user interface supports English, Armenian and Russian. English is the default.
- The user can switch the language from the header of the application layout, and on the login page.
- The layout and navigation, including their accessibility labels, are translated into all supported languages.
- The selected language persists in the browser.
- Products and categories have names and descriptions in English, Armenian and Russian. Users enter the translations; the system does not translate automatically.
- The English name is required. Armenian and Russian names and all descriptions are optional.
- A missing Armenian or Russian value is shown in English, separately for each name and description. If the English description is also missing, the English interface and any language without its own description show none.
- Other free-form text entered by users stays in its original language. This includes supplier information, user names, and stock references and notes.
- Searching by product or category name matches all three languages, whatever the selected language.
- Sorting by name follows the names as displayed in the selected language, including the English fallback.
- Fixed system labels, such as roles, statuses, movement types and stock reasons, are translated by the user interface.

---

# 10. Acceptance Criteria

The MVP is considered complete when:

1. Admin can authenticate.
2. The initial Admin account can be created through the setup procedure.
3. Public user registration is disabled.
4. Admin can create and manage user accounts.
5. Admin can assign and change user roles.
6. Access permissions work according to the RBAC matrix.
7. Deactivated users lose access and their refresh sessions are revoked.
8. Products can be created, viewed, updated, and soft-deleted.
9. Active and inactive product statuses work correctly.
10. Categories can be managed.
11. Suppliers can be managed.
12. Deactivated categories and suppliers cannot be newly assigned to new or existing products. Products that already reference them keep the reference.
13. Stock In operations update inventory correctly.
14. Stock Out operations update inventory correctly.
15. Insufficient stock prevents Stock Out operations.
16. Concurrent stock operations preserve data integrity.
17. Every successful inventory movement appears in Stock History.
18. Historical records remain available after product soft deletion.
19. Incorrect stock movements can be corrected through compensating operations.
20. Corrective movements retain references to their original movements.
21. Dashboard displays accurate inventory statistics.
22. Dashboard excludes inactive and soft-deleted products from active inventory statistics.
23. Search, filtering, sorting, and pagination work.
24. Backend validation and error handling work correctly.
25. Automated tests cover critical business rules.
26. Frontend and Backend are successfully integrated.
27. The application can be built and run using documented instructions.
28. Products and categories can be created and edited with names and descriptions in English, Armenian and Russian. Only the English name is required.
29. The interface shows names and descriptions in the selected language, falling back to English when a translation is missing.
30. Category names are unique ignoring letter case in each displayed language, while product names may repeat. A duplicate error identifies the conflicting field.
31. Searching by product or category name matches all three languages, whatever the selected language.
32. Sorting by product name follows the displayed names across pages. Categories are listed newest first.

---

# 11. Future Enhancements

The following features may be considered after MVP completion:

- Product image uploads.
- CSV and Excel exports.
- PDF reports.
- Low-stock notifications.
- Advanced inventory analytics.
- Audit logging.
- Docker deployment.
- Automated backups.
- Barcode and QR code support.

---

**End of Specification**

**Document:** requirements.md  
**Version:** 1.1  
**Project:** Inventory Management System