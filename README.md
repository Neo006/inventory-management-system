# Inventory Management System (IMS)

A full-stack inventory management application for managing products, suppliers, categories, stock operations, and inventory levels in a single warehouse.

<escape>**Project Status:** In Development  
**Version:** 1.0.0  
**Currency:** AMD</escape>

---

## Overview

Inventory Management System (IMS) is a portfolio project designed to demonstrate full-stack software development skills through a practical business application.

The system provides inventory tracking, stock movement management, user authentication, and role-based access control.

The application is being developed with a focus on clean architecture, data integrity, security, and maintainable code.

## Features

### Authentication and Authorization
- Secure user authentication.
- JWT-based access tokens.
- Refresh token session management.
- Role-based access control.
- User account activation and deactivation.

### Dashboard
- Total active products.
- Total stock quantity.
- Low-stock overview.
- Out-of-stock overview.
- Total inventory cost value.
- Recent stock movements.
- Inventory statistics.

### Product Management
- Create, view, update, and soft-delete products.
- Unique SKU validation.
- Product status management.
- Search, filtering, and pagination.
- Product categorization.
- Supplier association.

### Category Management
- Create and update categories.
- Activate and deactivate categories.
- View category information.
- Controlled deletion of unused categories.

### Supplier Management
- Create and update suppliers.
- Activate and deactivate suppliers.
- View supplier information.
- Controlled deletion of unused suppliers.

### Inventory Management
- Stock In operations.
- Stock Out operations.
- Real-time inventory balance updates.
- Stock movement history.
- Corrective stock movements.
- Protection against negative inventory balances.

### User Management
- Create users.
- Update user information.
- Assign roles.
- Activate and deactivate accounts.

---

## Technology Stack

| Area | Technology |
|---|---|
| Frontend | React |
| Language | TypeScript |
| Build Tool | Vite |
| Routing | React Router |
| Server State | TanStack Query |
| Styling | SCSS |
| Backend | Node.js |
| Framework | Express |
| Database | PostgreSQL |
| ORM | Prisma |
| Validation | Zod |
| Authentication | JWT |
| Password Hashing | bcrypt |
| Testing | Vitest |
| Frontend Testing | React Testing Library |
| API Testing | Supertest |

---

## Architecture

The project follows a layered backend architecture:

```text
Client (React)
     |
     | HTTP / REST API
     v
Express Routes
     |
     v
Middleware
     |
     v
Controllers
     |
     v
Services
     |
     v
Repositories
     |
     v
Prisma ORM
     |
     v
PostgreSQL
```

### Backend Responsibilities

- **Routes:** Define API endpoints and middleware.
- **Controllers:** Handle HTTP requests and responses.
- **Services:** Implement business logic and enforce business rules.
- **Repositories:** Handle database access.
- **Middleware:** Handle authentication, authorization, validation, and errors.

### Frontend Structure

The frontend is organized by features, with reusable UI components and shared application infrastructure.

---

## User Roles

The system supports three roles:

| Role | Responsibilities |
|---|---|
| ADMIN | Full administrative access, including user management and stock corrections. |
| MANAGER | Manage products, categories, suppliers, and daily stock operations. |
| EMPLOYEE | View inventory information and perform Stock In / Stock Out operations. |

All authorization rules are enforced by the backend.

---

## Project Structure

```text
inventory-management-system/
├── client/
│   └── src/
│
├── server/
│   ├── prisma/
│   └── src/
│
├── docs/
│   ├── requirements.md
│   ├── architecture.md
│   ├── database-design.md
│   ├── api-specification.md
│   ├── rbac-permissions.md
│   └── development-roadmap.md
│
├── CLAUDE.md
├── README.md
└── .gitignore
```

The frontend and backend are maintained as separate applications within one repository.

---

## Getting Started

<escape>**Note:** The project is currently in development. Setup instructions will be updated as the implementation progresses.</escape>

### Prerequisites

- Node.js
- npm
- PostgreSQL
- Git

### Installation

Clone the repository:

```bash
git clone https://github.com/Neo006/inventory-management-system.git
```

Navigate to the project directory:

```bash
cd inventory-management-system
```

Install frontend and backend dependencies after their respective applications have been initialized:

```bash
cd server
npm install
```

```bash
cd ../client
npm install
```

### Environment Variables

Environment variable examples and required configuration will be documented as backend and frontend setup is implemented.

Do not commit actual secrets or `.env` files.

### Database Setup

PostgreSQL database configuration, Prisma migrations, and the initial Admin seed process will be documented during database implementation.

---

## API

The backend exposes a REST API with the following base path:

```text
/api/v1
```

Main API modules:

- Authentication
- Users
- Products
- Categories
- Suppliers
- Stock
- Dashboard

Detailed endpoint specifications are available in:

`docs/api-specification.md`

---

## Documentation

Project documentation is maintained in the `docs/` directory.

| Document | Description |
|---|---|
| `requirements.md` | Software requirements and business rules |
| `architecture.md` | System architecture and technical decisions |
| `database-design.md` | Database schema and relationships |
| `api-specification.md` | REST API contracts |
| `rbac-permissions.md` | Roles and permissions |
| `development-roadmap.md` | Development phases and milestones |

Implementation instructions for Claude Code are maintained in the root `CLAUDE.md`.

---

## Development Roadmap

The project is being implemented in phases:

1. Project Infrastructure
2. Database Implementation
3. Backend Foundation
4. Authentication and User Management
5. Backend Master Data Modules
6. Inventory and Stock Operations
7. Dashboard and Reporting
8. Frontend Foundation
9. Frontend Feature Implementation
10. Testing and Quality Assurance
11. Finalization and Documentation

See `docs/development-roadmap.md` for details.

---

## Future Improvements

Potential features outside the initial MVP scope:

- Multiple warehouse support.
- Warehouse transfers.
- Barcode scanning.
- Purchase order management.
- Sales order management.
- Invoice generation.
- Advanced reporting.
- External ERP integrations.

---

## Author

Developed as a full-stack portfolio project.

**GitHub:** [Neo006](https://github.com/Neo006)

---

## License

License information will be added when the project license is selected.