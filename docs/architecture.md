# Inventory Management System
## System Architecture Document

**Version:** 1.0  
**Status:** Draft  
**Project:** Inventory Management System

---

# 1. Architecture Overview

## 1.1 Architecture Style

The application follows a modular client-server architecture.

The system is organized as a Monorepo containing two independent applications:

- Client — React frontend application.
- Server — Node.js backend application.

The frontend communicates with the backend through a REST API.

The backend is responsible for business logic, authentication, authorization, validation, and database operations.

PostgreSQL is the primary data storage system.

## 1.2 High-Level Architecture

```text
                    USER
                      |
                      v
             REACT APPLICATION
                      |
                HTTP / REST API
                      |
                      v
              EXPRESS SERVER
                      |
              MIDDLEWARE LAYER
                      |
                ROUTE LAYER
                      |
              CONTROLLER LAYER
                      |
               SERVICE LAYER
                      |
             REPOSITORY LAYER
                      |
                PRISMA ORM
                      |
                      v
                 POSTGRESQL
```

## 1.3 Core Architectural Principles

The application must follow these principles:

- Separation of concerns.
- Single Responsibility Principle.
- Modular architecture.
- Explicit dependency flow.
- Reusable business logic.
- Type safety.
- Backend-enforced security.
- Database integrity.
- Transactional consistency.
- Testability and maintainability.

---

# 2. Technology Stack

## 2.1 Frontend

| Technology | Purpose |
|---|---|
| React | UI library |
| TypeScript | Static typing |
| Vite | Development server and build tool |
| React Router | Client-side routing |
| TanStack Query | Server state management |
| SCSS | Styling |
| Vitest | Unit and component testing |
| React Testing Library | Component testing |

## 2.2 Backend

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Express.js | HTTP server framework |
| TypeScript | Static typing |
| Prisma | ORM and database access |
| PostgreSQL | Relational database |
| Zod | Input validation |
| JWT | Access token authentication |
| bcrypt | Password hashing |
| Vitest | Unit testing |
| Supertest | HTTP integration testing |

## 2.3 Development Tools

- Git and GitHub for version control.
- VS Code as the primary editor.
- npm for package management.
- Claude Code for AI-assisted development.
- Postman or an equivalent API client for API testing.

---

# 3. Project Structure

The application uses a Monorepo structure.

```text
inventory-management-system/
│
├── client/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── common/
│   │   │   ├── layout/
│   │   │   └── ui/
│   │   │
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── dashboard/
│   │   │   ├── products/
│   │   │   ├── categories/
│   │   │   ├── suppliers/
│   │   │   ├── stock/
│   │   │   ├── stock-history/
│   │   │   └── users/
│   │   │
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── routes/
│   │   ├── styles/
│   │   ├── types/
│   │   ├── utils/
│   │   ├── App.tsx
│   │   └── main.tsx
│   │
│   └── package.json
│
├── server/
│   ├── prisma/
│   │   ├── migrations/
│   │   ├── schema.prisma
│   │   └── seed.ts
│   │
│   ├── src/
│   │   ├── config/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── dashboard/
│   │   │   ├── products/
│   │   │   ├── categories/
│   │   │   ├── suppliers/
│   │   │   ├── stock/
│   │   │   ├── stock-history/
│   │   │   └── users/
│   │   │
│   │   ├── middlewares/
│   │   ├── utils/
│   │   ├── types/
│   │   ├── app.ts
│   │   └── server.ts
│   │
│   └── package.json
│
├── docs/
│   ├── requirements.md
│   ├── architecture.md
│   ├── database-design.md
│   ├── api-specification.md
│   ├── rbac-permissions.md
│   └── development-roadmap.md
│
├── .gitignore
├── CLAUDE.md
└── README.md
```

The frontend and backend must remain separate applications with independent dependencies and build processes.

---

# 4. Backend Architecture

## 4.1 Modular Architecture

The backend is organized by business modules.

Each module is responsible for a specific application domain.

Modules:

- Auth.
- Dashboard.
- Products.
- Categories.
- Suppliers.
- Stock.
- Stock History.
- Users.

Each module must encapsulate its own routes, controllers, services, repositories, schemas, and types where applicable.

## 4.2 Layered Architecture

The backend follows this request flow:

**Route → Middleware → Controller → Service → Repository → Database**

### Routes

Responsibilities:

- Define API endpoints.
- Connect endpoints to controllers.
- Apply appropriate middleware.
- Define authentication and authorization requirements.

Routes must not contain business logic.

### Controllers

Responsibilities:

- Receive HTTP requests.
- Extract validated request data.
- Call service methods.
- Return HTTP responses.
- Delegate errors to centralized error handling.

Controllers must not directly access Prisma or contain business logic.

### Services

Responsibilities:

- Implement business rules.
- Coordinate application operations.
- Validate business conditions.
- Coordinate repository calls.
- Manage database transactions when necessary.

Services must not depend on Express request or response objects.

### Repositories

Responsibilities:

- Encapsulate database access.
- Execute Prisma queries.
- Retrieve and persist data.
- Handle database-related operations.

Repositories must not contain HTTP logic or application-level business rules.

### Catalog Consistency

- Product creation and update run in one transaction that share-locks the category and supplier being assigned, so neither can be deactivated before the write commits.
- Product update also locks the product row, so it cannot change a product that is being soft-deleted.
- Category deletion locks the category row and counts its products before deleting. The `RESTRICT` foreign key remains the backstop.
- Supplier deletion locks the supplier row and counts its products and stock movements before deleting, with the same backstop.

### Schemas

Responsibilities:

- Define Zod validation schemas.
- Validate request bodies, parameters, and query strings.
- Provide validated and typed input to controllers.

All externally supplied data must be validated on the backend.

### Types

Responsibilities:

- Define shared module-specific TypeScript types.
- Define service inputs and outputs where necessary.
- Avoid unnecessary duplication of existing Prisma-generated types.

---

# 5. Frontend Architecture

## 5.1 Feature-Based Structure

The frontend follows a feature-based architecture.

Each feature encapsulates its own components, hooks, API functions, and types where appropriate.

Example:

```text
features/
└── products/
    ├── components/
    ├── hooks/
    ├── api/
    ├── types/
    └── pages/
```

## 5.2 Component Responsibilities

### Pages

Pages represent complete application views and connect feature components to routing.

### Feature Components

Feature components implement domain-specific UI functionality.

Examples:

- ProductTable.
- ProductForm.
- StockInForm.
- StockOutForm.
- StockHistoryTable.

### Common Components

Common components provide reusable UI functionality.

Examples:

- Button.
- Input.
- Modal.
- Select.
- Table.
- Pagination.
- LoadingSpinner.
- ConfirmDialog.

### Layout Components

Layout components provide the application's shared visual structure.

Examples:

- Sidebar.
- Header.
- MainLayout.
- AuthLayout.

## 5.3 State Management

The application distinguishes between server state and local UI state.

**TanStack Query** manages server state:

- API requests.
- Caching.
- Loading and error states.
- Data synchronization.
- Cache invalidation after mutations.

React local state manages temporary UI state:

- Modal visibility.
- Form input state.
- Selected filters before submission.
- Temporary interface interactions.

A global state management library is not required for the initial MVP.

## 5.4 Routing and Protected Pages

React Router manages application navigation.

Protected routes must prevent unauthenticated users from accessing authenticated application pages.

Role-based UI restrictions must improve the user experience but must never replace backend authorization.

---

# 6. API Architecture

## 6.1 API Design

The backend exposes a RESTful API.

All endpoints use the following prefix:

`/api/v1`

The API must use standard HTTP methods:

- GET — retrieve resources.
- POST — create resources or execute operations.
- PATCH — partially update resources.
- DELETE — delete or soft-delete resources where supported.

## 6.2 Response Format

Successful response:

```json
{
  "success": true,
  "data": {}
}
```

Error response:

```json
{
  "success": false,
  "error": {
    "code": "RESOURCE_NOT_FOUND",
    "message": "The requested resource was not found."
  }
}
```

The exact response structure may include pagination metadata where applicable.

## 6.3 HTTP Status Codes

The API must use appropriate HTTP status codes.

| Status | Meaning |
|---|---|
| 200 | OK |
| 201 | Created |
| 204 | No Content |
| 400 | Bad Request |
| 401 | Unauthorized |
| 403 | Forbidden |
| 404 | Not Found |
| 409 | Conflict |
| 413 | Content Too Large |
| 415 | Unsupported Media Type |
| 422 | Unprocessable Entity |
| 429 | Too Many Requests |
| 500 | Internal Server Error |

## 6.4 API Validation

All request inputs must be validated using Zod.

Validation must be applied to:

- Request body.
- URL parameters.
- Query parameters.

Invalid requests must be rejected before business logic is executed.

---

# 7. Authentication Architecture

## 7.1 Authentication Strategy

The application uses JWT-based authentication.

The authentication system uses:

- Short-lived access tokens.
- Refresh tokens.
- bcrypt password hashing.
- HttpOnly cookies for refresh token storage.

## 7.2 Access Tokens

Access tokens:

- Are short-lived.
- Are used to authorize API requests.
- Must contain the authenticated user's identifier.
- Must not contain sensitive personal information.
- Must be verified by authentication middleware.

The access token is sent using the Authorization header:

`Authorization: Bearer <access_token>`

## 7.3 Refresh Tokens

Refresh tokens:

- Are stored in HttpOnly cookies.
- Must have a limited lifetime.
- Must be stored in the database as cryptographic hashes.
- Must support revocation.
- Must be rotated when refreshed.

The refresh endpoint must verify the refresh token, its validity, its database record, and the associated user's active status.

Refresh token reuse must be handled securely.

## 7.4 Logout

Logout must revoke the current refresh session and clear the refresh token cookie.

## 7.5 User Status

Deactivated users must not be able to access protected functionality.

Role changes and account deactivation must take effect on subsequent protected requests.

The backend must verify the current user status and permissions rather than relying exclusively on potentially stale role information stored in a JWT.

## 7.6 Initial Admin Setup

The first Admin account must be created through a controlled initial setup procedure.

The setup process must not expose a public registration endpoint.

After initialization, additional users can be created only by an authenticated Admin.

---

# 8. Authorization Architecture

## 8.1 Role-Based Access Control

The application supports:

- Admin.
- Manager.
- Employee.

Authorization must be enforced by backend middleware and service-level business rules where necessary.

## 8.2 Middleware

The backend must provide:

**Authentication Middleware**

- Validates access tokens.
- Identifies the current user.
- Checks whether the account is active.

**Authorization Middleware**

- Checks whether the authenticated user has the required permission.
- Rejects unauthorized operations.

Example request flow:

```text
Request
   |
Authentication Middleware
   |
Authorization Middleware
   |
Validation Middleware
   |
Controller
   |
Service
```

The complete permission matrix is defined in `rbac-permissions.md`.

---

# 9. Database Architecture

## 9.1 Database

PostgreSQL is the primary relational database.

Prisma ORM is used for database access, schema management, and migrations.

## 9.2 Core Entities

The database contains:

- Users.
- Categories.
- Suppliers.
- Products.
- Inventory Balances.
- Stock Movements.
- Refresh Tokens.

## 9.3 Data Relationships

The database must preserve referential integrity.

Key relationships include:

- A category can have multiple products.
- A supplier can be associated with multiple products.
- A product has one inventory balance.
- A product can have multiple stock movements.
- A user can perform multiple stock movements.
- A user can have multiple refresh token sessions.
- A stock movement may reference another stock movement as its correction target.

## 9.4 Monetary Values

Monetary fields must use PostgreSQL `NUMERIC(14, 2)` or an equivalent exact decimal representation.

Floating-point types must not be used for prices or inventory cost calculations.

## 9.5 Soft Deletion

Products use soft deletion.

Soft-deleted product records must remain in the database to preserve historical relationships.

Categories and suppliers must not be physically deleted while related records depend on them.

## 9.6 Inventory Balance

The `inventory_balances` table stores the current stock quantity for each product.

Each product must have exactly one inventory balance.

Products are created with an initial quantity of zero.

Inventory balances must only be changed through Stock In and Stock Out application operations.

## 9.7 Stock Movement History

The `stock_movements` table stores immutable inventory movement records.

Every successful inventory operation must create a corresponding movement record.

Movement records must preserve:

- Product.
- User.
- Movement type.
- Quantity.
- Previous stock.
- New stock.
- Reason.
- Supplier where applicable.
- Reference.
- Notes.
- Correction relationship where applicable.
- Creation timestamp.

Historical movement records must not be modified or deleted through normal application operations.

---

# 10. Inventory Transaction Architecture

## 10.1 Transaction Requirements

Stock In and Stock Out operations must execute within a single PostgreSQL transaction.

The transaction must include:

1. Verify that the product exists and is ACTIVE.
2. Read and lock the current inventory balance.
3. Validate the requested quantity.
4. Calculate the resulting inventory balance.
5. Update the inventory balance.
6. Create the stock movement record.

If any step fails, the entire transaction must be rolled back.

## 10.2 Concurrency Control

Concurrent stock operations must not cause incorrect balances or negative inventory.

The implementation must use appropriate database locking or an equivalent atomic database operation.

A row-level lock such as PostgreSQL `SELECT ... FOR UPDATE` may be used to serialize operations affecting the same product balance.

## 10.3 Stock Out Validation

Before reducing inventory, the backend must verify that the available quantity is sufficient.

If the requested quantity exceeds the available balance, the operation must fail without changing the database.

## 10.4 Corrective Movements

Corrective movements must follow the same transactional rules as ordinary stock operations.

The original movement must remain unchanged.

The corrective movement must reference the original movement.

A movement must not be corrected more than once.

The database must preserve the integrity of the correction relationship.

---

# 11. Error Handling Architecture

The backend must use centralized error handling.

## 11.1 Error Flow

```text
Request
   |
Route
   |
Controller
   |
Service
   |
Repository
   |
Error
   |
Global Error Handler
   |
HTTP Error Response
```

## 11.2 Error Categories

The application must handle:

- Validation errors.
- Authentication errors.
- Authorization errors.
- Resource not found errors.
- Duplicate resource errors.
- Business rule violations.
- Insufficient stock errors.
- Database constraint violations.
- Unexpected internal errors.

## 11.3 Error Handling Rules

- Controllers must not duplicate global error formatting.
- Services must throw meaningful application errors.
- Database errors must be translated into appropriate application errors where necessary.
- Internal stack traces must never be returned to clients in production.
- All error responses must follow the standard API response structure.

---

# 12. Security Architecture

The application must implement the following security measures:

- Password hashing using bcrypt.
- Short-lived JWT access tokens.
- Hashed refresh token storage.
- HttpOnly refresh token cookies.
- Secure cookie configuration in production.
- Appropriate SameSite cookie settings.
- CSRF protection for cookie-based authentication flows where applicable.
- Backend-enforced RBAC.
- Zod input validation.
- Secure environment variable management.
- CORS configuration.
- Helmet security headers.
- Rate limiting for authentication endpoints.
- Protection against unauthorized user creation.
- No exposure of sensitive database or server details.

Secrets and credentials must never be committed to Git.

---

# 13. Testing Architecture

Testing is required for critical application functionality.

## 13.1 Backend Unit Tests

Unit tests must cover:

- Service business logic.
- Input validation.
- Authorization rules.
- Inventory calculations.
- Stock operation rules.
- Corrective movement rules.

## 13.2 Backend Integration Tests

Integration tests must cover:

- API endpoints.
- Authentication.
- Authorization.
- Database operations.
- Stock In transactions.
- Stock Out transactions.
- Concurrent inventory operations.
- Database constraint handling.

## 13.3 Frontend Tests

Frontend tests must cover:

- Reusable components.
- Forms and validation.
- User interactions.
- Protected routes.
- Role-based UI visibility.
- Loading and error states.

## 13.4 Critical Business Rules

Automated tests must verify:

1. Inventory cannot become negative.
2. Stock Out cannot exceed available stock.
3. Stock operations update balances and history atomically.
4. Concurrent operations preserve inventory consistency.
5. Inactive products cannot participate in stock operations.
6. Soft-deleted products cannot participate in stock operations.
7. Historical movements cannot be edited through regular application endpoints.
8. A movement cannot be corrected more than once.
9. Deactivated users cannot access protected functionality.
10. Only authorized roles can perform restricted operations.
11. The last active Admin cannot be deactivated or removed.

---

# 14. Configuration and Environment

The frontend and backend must use environment-based configuration.

Sensitive values must not be hardcoded.

The backend environment configuration may include:

- DATABASE_URL.
- JWT_ACCESS_SECRET.
- JWT_REFRESH_SECRET, if separate signing secrets are used.
- ACCESS_TOKEN_EXPIRES_IN.
- REFRESH_TOKEN_EXPIRES_IN.
- CLIENT_URL.
- PORT.
- NODE_ENV.

The frontend environment configuration may include:

- VITE_API_URL.

Environment files must be excluded from Git.

An `.env.example` file must document required environment variables without containing real credentials.

---

# 15. Development and Build Strategy

The frontend and backend must have independent development and build processes.

Development must support:

- Running the frontend development server.
- Running the backend development server.
- Running database migrations.
- Seeding the initial Admin account.
- Running automated tests.
- Building the frontend.
- Building the backend.

Database migrations must be version-controlled through Prisma.

Existing migrations must not be modified or deleted without an explicit reason.

---

# 16. Architectural Constraints

The following constraints must be respected throughout development:

1. Frontend must not access the database directly.
2. Controllers must not contain business logic.
3. Controllers must not access Prisma directly.
4. Services must not depend on Express request and response objects.
5. Repositories must encapsulate database access.
6. All external input must be validated on the backend.
7. All protected endpoints must enforce authentication and authorization.
8. Product CRUD must not modify inventory balances.
9. Inventory changes must occur only through Stock In and Stock Out operations.
10. Stock balance updates and movement creation must be atomic.
11. Historical stock movements must remain immutable through normal application functionality.
12. Product soft deletion must preserve historical relationships.
13. Monetary values must use exact decimal representations.
14. Database schema changes must use Prisma migrations.
15. Business rules must not be implemented exclusively in the frontend.
16. AI-generated code must be reviewed and tested before acceptance.

---

**End of Architecture Document**

**Document:** architecture.md  
**Version:** 1.0  
**Project:** Inventory Management System