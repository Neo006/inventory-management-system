# Inventory Management System

## Development Roadmap

**Version:** 1.0
**Status:** Draft

---

# 1. Overview

## 1.1 Purpose

This document defines the implementation roadmap for the Inventory Management System (IMS).

Development will follow a phased approach, starting with project infrastructure and database setup, followed by backend implementation, frontend development, testing, and final integration.

The goal is to build a functional, maintainable full-stack application suitable for portfolio presentation and technical interviews.

## 1.2 Development Principles

The project will follow these principles:

1. Implement features incrementally.
2. Keep backend and frontend responsibilities separated.
3. Follow the approved architecture and API specification.
4. Use TypeScript throughout the application.
5. Validate incoming data using Zod.
6. Keep business logic inside service layers.
7. Keep database access inside repository layers.
8. Write tests alongside feature implementation.
9. Use Git commits after completing meaningful development milestones.
10. Avoid implementing features outside the agreed MVP scope without updating the documentation.

## 1.3 Technology Stack

| Area              | Technology            |
| ----------------- | --------------------- |
| Frontend          | React                 |
| Frontend Language | TypeScript            |
| Build Tool        | Vite                  |
| Routing           | React Router          |
| Server State      | TanStack Query        |
| Styling           | SCSS                  |
| Frontend Forms    | React Hook Form, Zod  |
| Localization      | i18next, react-i18next |
| Backend           | Node.js               |
| Backend Framework | Express               |
| Backend Language  | TypeScript            |
| Database          | PostgreSQL            |
| ORM               | Prisma                |
| Validation        | Zod                   |
| Authentication    | JWT                   |
| Password Hashing  | bcrypt                |
| Testing           | Vitest                |
| Frontend Testing  | React Testing Library |
| API Testing       | Supertest             |

---

# 2. Development Phases

## Phase 1 — Project Infrastructure

**Goal:** Establish the monorepo and development environment.

### Tasks

- Initialize Git repository.
- Configure the monorepo structure.
- Initialize the frontend application using Vite.
- Initialize the backend application.
- Configure TypeScript for both applications.
- Configure ESLint and Prettier.
- Install and configure required dependencies.
- Configure environment variables.
- Configure PostgreSQL connection.
- Configure Prisma.
- Create initial Prisma schema.
- Configure development scripts.

### Expected Structure

```text
inventory-management-system/
├── client/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── vite.config.ts
│
├── server/
│   ├── prisma/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── modules/
│   │   ├── utils/
│   │   └── app.ts
│   └── package.json
│
├── docs/
├── .gitignore
├── CLAUDE.md
└── README.md
```

### Completion Criteria

- Frontend development server starts successfully.
- Backend development server starts successfully.
- PostgreSQL connection works.
- Prisma can connect to the database.
- TypeScript compilation works.
- Git repository contains the initial project structure.

---

## Phase 2 — Database Implementation

**Goal:** Implement the database schema and establish database integrity.

### Tasks

- Define User model.
- Define Category model.
- Define Supplier model.
- Define Product model.
- Define InventoryBalance model.
- Define StockMovement model.
- Define RefreshToken model.
- Configure enums and relationships.
- Add unique constraints.
- Add required indexes.
- Configure foreign key behavior.
- Implement initial database migration.
- Create initial Admin seed process.

### Completion Criteria

- All database models match `database-design.md`.
- Migrations execute successfully.
- Relationships and constraints work correctly.
- Initial Admin can be created through the seed process.
- A product can be created with an initial inventory balance of zero.

---

## Phase 3 — Backend Foundation

**Goal:** Build the reusable backend infrastructure.

### Tasks

- Configure Express application.
- Configure middleware.
- Configure Prisma client.
- Implement centralized error handling.
- Implement 404 handler.
- Implement request logging.
- Implement response utilities.
- Implement Zod validation middleware.
- Implement authentication middleware.
- Implement role authorization middleware.
- Configure CORS.
- Configure Helmet.
- Configure rate limiting.
- Configure environment validation.

### Expected Backend Structure

```text
server/src/
├── config/
├── middleware/
├── modules/
│   ├── auth/
│   ├── users/
│   ├── products/
│   ├── categories/
│   ├── suppliers/
│   ├── stock/
│   └── dashboard/
├── utils/
├── app.ts
└── server.ts
```

Each feature module should follow the established structure:

```text
module/
├── module.routes.ts
├── module.controller.ts
├── module.service.ts
├── module.repository.ts
└── module.schema.ts
```

The exact file organization may be adjusted when justified by implementation needs, but the separation of responsibilities must remain consistent.

### Completion Criteria

- Express application starts successfully.
- Middleware is registered correctly.
- Validation errors return a consistent response.
- Application errors are handled centrally.
- Protected routes require authentication.
- Role restrictions are enforced by the backend.

---

## Phase 4 — Authentication and User Management

**Goal:** Implement secure authentication and administrative user management.

### Tasks

#### Authentication

- Implement login.
- Implement logout.
- Implement access token generation.
- Implement refresh token generation.
- Store only hashed refresh tokens.
- Set refresh token in HttpOnly cookie.
- Implement token refresh.
- Implement current user endpoint.
- Implement logout and refresh token revocation.
- Implement inactive user restrictions.

#### User Management

- Implement user listing.
- Implement user details.
- Implement user creation.
- Implement user updates.
- Implement role assignment.
- Implement account activation.
- Implement account deactivation.
- Enforce last active Admin protection.

### Completion Criteria

- Users can log in and log out.
- Access tokens expire according to configuration.
- Refresh flow works securely.
- Passwords are stored as hashes.
- Inactive users cannot access protected endpoints.
- Only Admin can manage users.
- Last active Admin protection works.

---

## Phase 5 — Backend Master Data Modules

**Goal:** Implement the main inventory entities.

### Tasks

#### Categories

- List categories.
- Get category details.
- Create category.
- Update category.
- Activate and deactivate category.
- Physically delete unused category.

#### Suppliers

- List suppliers.
- Get supplier details.
- Create supplier.
- Update supplier.
- Activate and deactivate supplier.
- Physically delete unused supplier.

#### Products

- List products.
- Get product details.
- Create product.
- Update product.
- Deactivate and reactivate product.
- Soft-delete product.
- Implement search.
- Implement filtering.
- Implement pagination.

### Completion Criteria

- CRUD operations work according to the API specification.
- Role permissions are enforced.
- SKU uniqueness is enforced.
- Inactive categories and suppliers cannot be newly assigned to new or existing products. Products that already reference them keep the reference.
- Product deletion preserves historical inventory data.
- Product CRUD never changes stock quantity.

---

## Phase 6 — Inventory and Stock Operations

**Goal:** Implement the core inventory functionality.

### Tasks

#### Inventory Balances

- Create an inventory balance when a product is created.
- Retrieve balances.
- Ensure one balance record per product.

#### Stock In

- Implement Stock In endpoint.
- Validate quantity.
- Validate product status.
- Validate optional supplier.
- Update inventory balance.
- Create stock movement history record.

#### Stock Out

- Implement Stock Out endpoint.
- Validate quantity.
- Validate product status.
- Prevent negative stock.
- Update inventory balance.
- Create stock movement history record.

#### Stock History

- List stock movements.
- Retrieve movement details.
- Filter by product.
- Filter by movement type.
- Filter by date range.
- Filter by user.
- Implement pagination.

#### Stock Corrections

- Implement corrective movement endpoint.
- Allow only Admin.
- Reference the original movement.
- Create a compensating movement.
- Preserve the original movement.
- Prevent duplicate direct corrections.
- Enforce normal inventory validation rules.

### Important Technical Requirements

- Balance updates and movement creation must occur in a single database transaction.
- Concurrent stock operations must not produce incorrect balances.
- Use row-level locking or an equivalent atomic database strategy.
- Stock history must be append-only.
- Never allow stock quantity to become negative.

### Completion Criteria

- Stock In updates balances correctly.
- Stock Out updates balances correctly.
- Invalid operations are rejected.
- Concurrent operations preserve inventory consistency.
- Every successful operation creates a history record.
- Corrections preserve original records.

---

## Phase 7 — Dashboard and Reporting

**Goal:** Implement inventory overview and statistics.

### Tasks

- Implement dashboard overview endpoint.
- Calculate active product count.
- Calculate total categories (active).
- Calculate total suppliers (active).
- Calculate total stock quantity.
- Calculate low-stock count.
- Calculate out-of-stock count.
- Implement out-of-stock endpoint (`GET /dashboard/out-of-stock`).
- Calculate total inventory cost value.
- Retrieve recent stock movements.
- Implement stock statistics.
- Support date filters where specified.

### Completion Criteria

- Dashboard values match the actual database data.
- Inactive and deleted products are excluded where required.
- Low-stock and out-of-stock calculations are correct.
- Monetary calculations use precise decimal values.

---

## Phase 8 — Frontend Foundation

**Goal:** Build the frontend architecture and reusable UI foundation.

**Status:** Complete (2026-12-29). Client tests (349 in 17 files), type check and production build pass.

### Manual Verification

Two-tab session refresh (`architecture.md`, 13.3), checked in the browser with three signed-in tabs and the `ims-auth-session` Web Lock held in the third:

- The two reloaded tabs waited for the lock together (`held: 1`, `pending: 2`).
- After the release, both completed `POST /auth/refresh` and `GET /auth/me` with 200. The second refresh sent the cookie set by the first.
- After the 45-second lock timeout, both showed the retry message and recovered with "Try again".

The IndexedDB fallback was not part of this manual check.

### Tasks

The details are defined in `architecture.md`, section 5.

#### Tooling

- Add the Vite and test configuration, `index.html` and `client/.env.example`.
- Add a TypeScript type-check script (`vite build` does not check types).
- Configure ESLint and Prettier for the client.

#### Foundation

- Configure React Router.
- Configure TanStack Query.
- Configure SCSS structure.
- Create global styles.
- Define design tokens (light theme).
- Set up i18next and react-i18next with English translation files.

#### Authentication and Session

- Configure the API client (`fetch` wrapper).
- Configure authentication state handling with a memory-only access token.
- Implement login, logout, token refresh and session restore on reload.
- Implement per-tab single-flight refresh and the cross-tab lock with its IndexedDB fallback.
- Create a minimal login page.
- Implement protected and role-based routes, and separate forbidden and not-found pages.

#### Components and Layout

- Create reusable UI components.
- Create reusable form components (React Hook Form and Zod v4).
- Create reusable tables, pagination and a searchable select.
- Create a modal, a confirmation dialog and toast notifications.
- Create loading, empty and error states.
- Create the application layout with placeholder pages.
- Create an accessible, collapsible sidebar navigation.
- Create the header with the user menu, logout and language switcher.

#### Tests

- API client.
- Session handling, including the cross-tab lock (IndexedDB tests use `fake-indexeddb`, a development dependency).
- Route guards.
- Shared components.
- Language selection and persistence.

### Suggested Frontend Structure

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

### Completion Criteria

- Frontend application starts successfully.
- Routing works.
- Global styles are configured.
- Reusable components are available.
- API client handles authentication and errors.
- A user can log in, reload the page and log out.
- Protected frontend routes work, with separate forbidden and not-found pages.
- All UI text comes from translation files, and the selected language persists.
- Tests, type check and production build pass.

---

## Phase 9 — Frontend Feature Implementation

**Goal:** Build the complete user interface.

### Tasks

#### Authentication

- Refine the login page. The session flow itself is built in Phase 8.

#### Categories

Completed with English, Armenian and Russian names and descriptions, with English fallback.

- Category list.
- Create and edit forms.
- Activate and deactivate actions.
- Delete action for authorized users.

#### Multilingual Categories and Products

**Goal:** Add English, Armenian and Russian names and descriptions to categories and products, after the Categories screens and before the Products frontend.

##### Database

- Add the nullable translation columns to `categories` and `products`.
- Add the Armenian and Russian unique indexes on category names. Product names get no unique index.
- Check that existing names and descriptions are in English.

##### Backend

- Accept and return `nameHy`, `nameRu`, `descriptionHy` and `descriptionRu`, including in product names referenced by dashboard, stock history and balance responses.
- Search names in all three languages.
- Add the `lang` parameter and sort by displayed name (`api-specification.md`, 2.5).
- Name the conflicting field in every duplicate error: category names, product SKU and user email.

##### Frontend

- Add the shared English fallback helper.
- Add the three-language inputs to the existing category forms, and show categories in the selected language.
- Show duplicate errors at the conflicting field.

The Products screens use these from the start.

##### Tests

- Fallback and category name uniqueness, including collisions through the English fallback.
- Repeated product names are accepted.
- Search in each language, and sorting by displayed name across pages.
- Duplicate error fields.

##### Done When

- The behaviour matches `requirements.md`, `database-design.md` and `api-specification.md`.
- The migration succeeds on existing data.
- Tests, type checks and production builds pass.

#### Products

- Product list.
- Product details.
- Create product form.
- Edit product form.
- Product status actions.
- Search, filters, and pagination.

#### Dashboard

- Inventory overview cards.
- Low-stock section.
- Out-of-stock information.
- Recent movements.
- Stock statistics.

#### Suppliers

- Supplier list.
- Create and edit forms.
- Activate and deactivate actions.
- Delete action for authorized users.

#### Stock Operations

- Stock In form.
- Stock Out form.
- Inventory balance view.
- Stock movement history. The user filter is shown to Admin only, because only Admin can list users.
- Movement details.
- Stock correction interface for Admin.

#### User Management

- User list.
- Create user form.
- Edit user form.
- Role assignment.
- Account activation and deactivation.
- Password reset.

### Completion Criteria

- All MVP modules are accessible through the interface.
- Forms display validation errors.
- Tables support required filtering and pagination.
- UI actions respect user roles.
- Loading, empty, and error states are handled.
- Backend remains the source of truth for authorization.

---

## Phase 10 — Testing and Quality Assurance

**Goal:** Verify functionality, security, and data integrity.

### Backend Tests

- Unit tests for services.
- Repository tests where appropriate.
- API integration tests.
- Authentication tests.
- Authorization tests.
- Validation tests.
- Stock operation tests.
- Stock correction tests.
- Concurrent stock operation tests.

### Frontend Tests

- Component tests.
- Form validation tests.
- Authentication flow tests.
- Role-based UI tests.
- Feature interaction tests.

### Manual Testing

- Admin workflow.
- Manager workflow.
- Employee workflow.
- Product lifecycle.
- Stock In and Stock Out.
- Stock history.
- Stock corrections.
- User management.
- Invalid and unauthorized requests.

### Completion Criteria

- Critical business rules are covered by automated tests.
- No known critical authorization issues remain.
- Inventory calculations are correct.
- No known critical data-integrity issues remain.
- Main user workflows work end to end.

---

## Phase 11 — Finalization and Documentation

**Goal:** Prepare the application for portfolio presentation.

### Tasks

- Complete README.md.
- Document installation instructions.
- Document environment variables.
- Document database setup and migrations.
- Document seed process.
- Document development commands.
- Add screenshots.
- Add sample/demo data.
- Review error handling.
- Review security configuration.
- Verify production build.
- Review Git history.
- Prepare demo credentials where appropriate.

### Completion Criteria

- A new developer can follow the README and run the project.
- Database setup is documented.
- Application can be built successfully.
- Main application workflows are demonstrable.
- Repository is organized and presentable.

---

# 3. Git Workflow

Development should use small, meaningful commits.

Suggested commit naming:

| Prefix      | Purpose                       |
| ----------- | ----------------------------- |
| `feat:`     | New feature                   |
| `fix:`      | Bug fix                       |
| `refactor:` | Code restructuring            |
| `test:`     | Tests                         |
| `docs:`     | Documentation                 |
| `chore:`    | Configuration and maintenance |

Examples:

```text
chore: initialize monorepo structure
feat: configure prisma and database schema
feat: implement authentication module
feat: add product CRUD endpoints
feat: implement stock operations
test: add inventory transaction tests
feat: implement dashboard overview
```

Avoid combining unrelated changes in a single commit.

---

# 4. MVP Completion Checklist

The MVP is considered complete when all of the following are implemented:

- [ ] Authentication and session management.
- [ ] Role-based access control.
- [ ] User management.
- [ ] Dashboard.
- [ ] Products CRUD.
- [ ] Categories management.
- [ ] Multilingual categories and products (English, Armenian, Russian).
- [ ] Suppliers management.
- [ ] Inventory balances.
- [ ] Stock In.
- [ ] Stock Out.
- [ ] Stock movement history.
- [ ] Stock movement corrections.
- [ ] Search, filtering, and pagination.
- [ ] Backend validation.
- [ ] Frontend validation.
- [ ] Automated tests for critical functionality.
- [ ] Responsive user interface.
- [ ] Documentation and setup instructions.

---

# 5. Out of Scope for MVP

The following features are not planned for the initial MVP:

- Multiple warehouses.
- Warehouse transfers.
- Barcode scanning.
- Purchase order management.
- Sales order management.
- Customer management.
- Supplier payment management.
- Invoice generation.
- Advanced accounting.
- Automated email notifications.
- Mobile application.
- Multi-currency support.
- External ERP integrations.

These features may be considered for future versions.

---

# 6. Development Execution Strategy

The project will be implemented in small, reviewable tasks.

For each task:

1. Review the relevant requirements and architecture.
2. Define the expected behavior.
3. Implement the feature.
4. Review the generated code.
5. Run relevant tests.
6. Fix identified issues.
7. Verify that existing functionality still works.
8. Commit the completed changes.

Claude Code will be used as the primary coding assistant for implementation.

ChatGPT will assist with:

- Architecture decisions.
- Task planning.
- Code review.
- Debugging.
- Technical explanations.
- Testing strategy.
- Documentation consistency.

Implementation must follow the approved project documents. If a requirement or architectural decision needs to change, update the relevant documentation before proceeding with implementation.

---

**End of Development Roadmap**

**Document:** development-roadmap.md
**Version:** 1.0
**Project:** Inventory Management System
