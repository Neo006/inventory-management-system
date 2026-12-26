# CLAUDE.md
# Inventory Management System

This file contains the mandatory instructions for Claude Code when working on this repository.

Claude Code must follow these instructions for all implementation, debugging, refactoring, and testing tasks.

---

# 1. Project Overview

Inventory Management System (IMS) is a full-stack web application for managing inventory in a single warehouse.

## Core Features

- Authentication and authorization.
- Role-based access control (RBAC).
- Dashboard and inventory statistics.
- Product management.
- Category management.
- Supplier management.
- Stock In and Stock Out operations.
- Inventory balance tracking.
- Stock movement history.
- Stock movement corrections.
- User management.

## Business Context

- Single warehouse.
- Currency: AMD.
- No public user registration.
- Three user roles: ADMIN, MANAGER, EMPLOYEE.

The project is intended as a portfolio-quality full-stack application. Code must be maintainable, understandable, secure, and consistent.

---

# 2. Technology Stack

## Frontend

- React
- TypeScript
- Vite
- React Router
- TanStack Query
- SCSS
- React Hook Form
- Zod (with `@hookform/resolvers`)
- i18next and react-i18next

## Backend

- Node.js
- Express
- TypeScript
- PostgreSQL
- Prisma ORM
- Zod

## Authentication and Security

- JWT access tokens.
- Refresh tokens stored as hashes in the database.
- Refresh token delivered through an HttpOnly cookie.
- bcrypt for password hashing.
- Helmet.
- CORS.
- Rate limiting.

## Testing

- Vitest.
- React Testing Library.
- Supertest.

Do not introduce additional major libraries without a clear technical reason and explicit approval.

---

# 3. Project Documentation

The `docs/` directory contains the approved project documentation.

```text
docs/
├── requirements.md
├── architecture.md
├── database-design.md
├── api-specification.md
├── rbac-permissions.md
└── development-roadmap.md
```

Before implementing a feature, review the relevant documentation.

Documentation defines the expected application behavior and is the primary source of truth.

If two documents conflict:

1. Identify the exact conflict.
2. Explain its technical impact.
3. Do not silently choose one interpretation.
4. Ask for clarification before implementing the affected behavior.

Do not independently change approved business requirements or architectural decisions.

If an implementation requires a documentation change, explain why and propose the change before applying it.

---

# 4. Architecture Rules

## 4.1 Backend Architecture

Use the following request flow:

```text
Route
  ↓
Middleware
  ↓
Controller
  ↓
Service
  ↓
Repository
  ↓
Prisma / PostgreSQL
```

Each layer has a specific responsibility.

### Routes

- Define API endpoints.
- Attach middleware.
- Connect endpoints to controllers.
- Do not contain business logic.

### Controllers

- Receive HTTP requests.
- Extract validated input.
- Call service methods.
- Return HTTP responses.
- Do not contain database queries.
- Do not implement business rules.

### Services

- Contain business logic.
- Enforce business rules.
- Coordinate repository operations.
- Handle transaction boundaries when appropriate.
- Do not directly handle Express request or response objects.

### Repositories

- Handle database access.
- Use Prisma for queries and mutations.
- Do not contain HTTP logic.
- Do not duplicate business rules that belong in services.

## 4.2 Module Structure

Follow this structure for backend feature modules:

```text
module/
├── module.routes.ts
├── module.controller.ts
├── module.service.ts
├── module.repository.ts
└── module.schema.ts
```

Additional files are allowed when genuinely needed, for example:

- `module.types.ts`
- `module.constants.ts`
- `module.test.ts`

Do not create unnecessary abstractions or files.

## 4.3 Frontend Architecture

Organize the frontend by features.

Suggested structure:

```text
client/src/
├── app/
│   ├── router/
│   ├── providers/
│   └── layouts/
├── components/
│   ├── ui/
│   └── shared/
├── features/
│   ├── auth/
│   ├── dashboard/
│   ├── products/
│   ├── categories/
│   ├── suppliers/
│   ├── stock/
│   ├── stock-history/
│   └── users/
├── hooks/
├── lib/
├── locales/
├── styles/
├── types/
└── main.tsx
```

Keep feature-specific components, hooks, API functions, and types close to their feature.

Avoid putting all application logic into global components or utility files.

All user-visible UI text must come from translation files.

---

# 5. Naming Conventions

Use consistent and descriptive names.

## Backend

- Variables and functions: `camelCase`.
- Classes and React components: `PascalCase`.
- Constants: `UPPER_SNAKE_CASE` where appropriate.
- Files: follow the existing module naming convention.
- Database models: `PascalCase`.
- Database fields: follow the Prisma schema conventions.

Use descriptive function names.

Examples:

```typescript
getProductsController
getProductByIdController
createProductController

getProductsService
getProductByIdService
createProductService

getProductsRepository
getProductByIdRepository
createProductRepository
```

The same operation should use consistent naming across layers.

## Frontend

- React components: `PascalCase`.
- Hooks: `useCamelCase`.
- Functions and variables: `camelCase`.
- Types and interfaces: `PascalCase`.

Avoid unclear abbreviations and overly generic names.

---

# 6. TypeScript Rules

TypeScript must be used throughout the frontend and backend.

Requirements:

1. Prefer explicit types for public function parameters and return values.
2. Avoid `any`.
3. Use `unknown` when the type is not known.
4. Narrow unknown values safely.
5. Define reusable types where appropriate.
6. Avoid unnecessary type assertions.
7. Keep strict TypeScript settings enabled.
8. Handle nullable and optional values explicitly.
9. Do not suppress TypeScript errors merely to make compilation pass.

Do not use `@ts-ignore` or `@ts-expect-error` without a clear explanation and technical justification.

Do not weaken TypeScript configuration to bypass implementation problems.

---

# 7. Validation Rules

Use Zod for backend input validation.

Validate:

- Request body.
- Route parameters.
- Query parameters.
- Authentication input.
- Product input.
- Category input.
- Supplier input.
- Stock operation input.
- User management input.

Validation must happen before business logic executes.

Do not trust frontend validation.

The backend is responsible for validating all incoming data.

Reuse schemas where appropriate, but avoid making unrelated endpoints share overly broad schemas.

---

# 8. Database and Prisma Rules

PostgreSQL is the source of truth for persistent application data.

Use Prisma ORM for normal database operations.

Requirements:

- Follow `database-design.md`.
- Preserve foreign key relationships.
- Use appropriate unique constraints.
- Use database transactions for related operations.
- Avoid unnecessary queries.
- Avoid N+1 query patterns.
- Use precise decimal types for monetary values.
- Never use JavaScript floating-point arithmetic for financial calculations when exact decimal arithmetic is required.

## 8.1 Database Migrations

- Use Prisma migrations for schema changes.
- Do not modify an already-applied migration to change database structure.
- Create a new migration for subsequent schema changes.
- Never reset or drop the database without explicit approval.
- Never delete existing user data to resolve migration issues without explicit approval.

## 8.2 Repository Rules

All normal database queries must be implemented in repository files.

Services must call repositories instead of directly accessing Prisma models.

Exceptions, such as transaction coordination or row-level locking, must be justified and follow the approved architecture.

---

# 9. Inventory Business Rules

These rules are critical and must never be violated.

## 9.1 Products

- Creating a product initializes its inventory balance to zero.
- Product CRUD must never directly modify inventory quantity.
- Initial inventory must be recorded through Stock In.
- Inactive products cannot participate in new stock operations.
- Deleted products cannot participate in new stock operations.
- Soft deletion must preserve inventory history.

## 9.2 Stock In

- Quantity must be a positive integer.
- Product must be ACTIVE.
- Inventory balance must be increased.
- A stock movement record must be created.
- Balance update and history creation must happen in one database transaction.

## 9.3 Stock Out

- Quantity must be a positive integer.
- Product must be ACTIVE.
- Requested quantity cannot exceed available stock.
- Inventory balance must be decreased.
- A stock movement record must be created.
- Balance update and history creation must happen in one database transaction.

## 9.4 Concurrency

Concurrent stock operations must not produce incorrect inventory balances.

Use PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) or another technically justified atomic strategy.

Do not implement stock updates using an unsafe read-modify-write sequence.

## 9.5 Stock History

Stock movement history is append-only.

Never edit or delete original stock movement records through normal application functionality.

Corrections must create new compensating movements referencing the original movement.

Only Admin can create corrective movements.

Prevent duplicate direct corrections of the same original movement.

## 9.6 Monetary Values

Use precise decimal values for:

- Cost price.
- Selling price.
- Total inventory cost value.

Do not use imprecise floating-point calculations for financial data.

---

# 10. RBAC Rules

The system has three roles:

- ADMIN
- MANAGER
- EMPLOYEE

Always follow `rbac-permissions.md`.

Important rules:

- Only Admin can manage users.
- Only Admin can assign roles.
- Only Admin can create corrective stock movements.
- Admin and Manager can manage products.
- Admin and Manager can manage categories and suppliers.
- Only Admin can physically delete unused categories and suppliers.
- All roles can perform Stock In and Stock Out.
- All roles can view stock history.
- All roles can view dashboard information.

Authorization must be enforced on the backend.

Hiding frontend buttons is not sufficient security.

Never trust a role value supplied by the frontend.

Always verify the user's current account status and permissions.

The system must always have at least one active Admin.

---

# 11. Authentication and Security Rules

- Hash passwords using bcrypt.
- Never store plain-text passwords.
- Use short-lived JWT access tokens.
- Store refresh token hashes in the database.
- Deliver refresh tokens through HttpOnly cookies.
- Revoke refresh sessions on logout and user deactivation.
- Reject inactive users.
- Verify current user status and role for protected requests.
- Protect refresh flows against CSRF.
- Configure CORS explicitly.
- Use Helmet.
- Apply appropriate rate limits.
- Never expose secrets in source code.
- Never commit `.env` files.
- Return safe production error messages.
- Do not expose password hashes or refresh token hashes through API responses.

Security decisions must follow the approved architecture and API documentation.

---

# 12. API Conventions

API base path:

```text
/api/v1
```

Use RESTful endpoint conventions defined in `api-specification.md`.

Success response format:

```json
{
  "success": true,
  "data": {}
}
```

Error response format:

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Error message"
  }
}
```

Use appropriate HTTP status codes.

Examples:

- `200 OK`
- `201 Created`
- `204 No Content` where appropriate.
- `400 Bad Request`
- `401 Unauthorized`
- `403 Forbidden`
- `404 Not Found`
- `409 Conflict`
- `422 Unprocessable Entity` where defined by the API conventions.
- `500 Internal Server Error`

Do not introduce inconsistent response formats across modules.

---

# 13. Error Handling

Use centralized error handling.

Requirements:

- Do not silently swallow errors.
- Do not expose internal stack traces in production responses.
- Use consistent error codes.
- Handle expected business errors explicitly.
- Handle Prisma errors appropriately.
- Log unexpected errors.
- Avoid duplicating error-handling logic across controllers.

Services should throw appropriate application errors or use the established error-handling convention.

---

# 14. Testing Rules

Write tests for critical functionality.

Prioritize:

- Authentication.
- Authorization.
- Input validation.
- Product business rules.
- Stock In.
- Stock Out.
- Inventory balance consistency.
- Concurrent stock operations.
- Stock corrections.
- User management restrictions.
- Last active Admin protection.

Before considering a task complete:

1. Run relevant tests.
2. Run TypeScript checks.
3. Fix introduced errors.
4. Verify that existing functionality is not broken.

Never claim tests passed without actually running them.

Do not remove or weaken tests just to make implementation pass.

---

# 15. Code Quality

Write code that is:

- Readable.
- Maintainable.
- Explicit.
- Consistent.
- Properly typed.
- Easy to test.

Avoid:

- Unnecessary abstractions.
- Overengineering.
- Duplicated business logic.
- Giant files with unrelated responsibilities.
- Excessive comments that repeat the code.
- Premature optimization.
- Unnecessary dependencies.

Prefer straightforward solutions that match the project's current complexity.

Do not refactor unrelated code while implementing a narrowly scoped feature unless required.

---

# 16. Git Rules

Use meaningful, focused commits.

Commit prefixes:

- `feat:`
- `fix:`
- `refactor:`
- `test:`
- `docs:`
- `chore:`

Examples:

```text
feat: implement product CRUD
fix: prevent negative inventory balances
test: add stock operation tests
docs: update API specification
```

Do not:

- Commit `.env` files.
- Commit secrets or credentials.
- Rewrite Git history without approval.
- Push changes to remote without explicit approval.
- Make destructive Git operations without explicit approval.

Before committing, inspect the changed files and verify the relevant checks.

---

# 17. Claude Code Working Procedure

Follow this procedure for every assigned task.

## Step 1 — Understand

- Read the relevant documentation.
- Inspect the existing code.
- Identify affected modules.
- Understand existing conventions.
- Identify dependencies and potential side effects.

Do not assume the codebase has a structure that has not been verified.

## Step 2 — Plan

Before making changes:

- Explain the intended implementation.
- List the files expected to be created or modified.
- Identify important technical decisions.
- Identify possible risks.

For small, straightforward changes, keep the plan concise.

## Step 3 — Implement

- Implement only the requested scope.
- Follow existing architecture and conventions.
- Reuse existing utilities and components.
- Avoid unrelated changes.
- Do not silently change requirements.

## Step 4 — Verify

- Run relevant tests.
- Run TypeScript checks.
- Inspect the final diff.
- Report any remaining problems.

## Step 5 — Report

At the end of the task, summarize:

1. What was implemented.
2. Which files were created or modified.
3. Which tests and checks were executed.
4. Whether they passed.
5. Any remaining issues or decisions requiring approval.

---

# 18. Important Restrictions

Claude Code must not:

1. Change the approved technology stack without approval.
2. Change database architecture without approval.
3. Change API contracts without approval.
4. Change RBAC permissions without approval.
5. Remove documented business rules.
6. Add features outside the agreed MVP scope without approval.
7. Reset or delete the database without approval.
8. Delete existing project files without explaining why.
9. Install unnecessary dependencies.
10. Claim that functionality works without verification.
11. Commit or push changes without explicit approval.

When uncertain, stop and explain the issue instead of making an important assumption.

---

# 19. Final Instruction

Treat the documentation in `docs/` and the rules in this file as the project's agreed baseline.

The priority is to build a reliable, secure, well-structured full-stack application through small, understandable, verifiable steps.

Do not optimize for generating large amounts of code quickly.

Optimize for correctness, maintainability, learning, and a high-quality portfolio result.