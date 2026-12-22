---
name: quality-gate
description: Run relevant tests, TypeScript checks and production builds, review security and architecture where relevant, and report actual results. Use before declaring work complete, before a commit, or when asked whether the project is in a good state.
argument-hint: "[scope: module, path or 'all']"
---

# Quality gate

Scope: $ARGUMENTS (if empty, the uncommitted changes including untracked files; if the tree is clean, the whole project)

This skill verifies and reports. Do not fix anything unless the user asked for fixes or a calling workflow such as `implement-module` handles them.

## 1. Determine what applies

List the changed files and affected workspaces. Read the current `package.json` scripts; do not assume a test suite or linter exists. Changes to shared configuration or root manifests affect both workspaces.

## 2. Run checks

From the repository root, for each affected workspace (`server`, `client`):

| Check | Command |
| --- | --- |
| Type check | `npx --no-install tsc --noEmit -p <workspace>/tsconfig.json` |
| Tests | `npm run test --workspace=<workspace>` |
| Build | `npm run build --workspace=<workspace>` |

If `schema.prisma` changed, also run `npx --no-install prisma validate` from `server/`.

Run every applicable check even if an earlier one fails. Do not run migrations, seeds or resets, and do not install packages. Run database tests only against a confirmed test database.

## 3. Review

Use the agents that match the change, in parallel, and give each the list of changed files:

| Agent | When |
| --- | --- |
| `qa-reviewer` | behavior or tests changed in a non-trivial way |
| `security-reviewer` | auth, users, permissions, middleware, configuration, endpoints or sensitive data |
| `architecture-reviewer` | modules, layering, schema, API contracts or business logic |

Skip reviews for documentation-only or trivial changes and say that you skipped them. When `qa-reviewer` is used and would repeat the commands in step 2, let it run them and report its results, so tests do not run twice at once against one database.

Confirm serious agent findings by reading the code before reporting them as facts.

## 4. Report

| Check | Command | Result | Notes |
| --- | --- | --- | --- |

Results are **pass** (ran and exited successfully), **fail** (include the relevant error output) or **not run** (give the reason). A missing script, no test files or an empty workspace is **not run**, never pass.

Then list review findings by severity, unresolved risks and checks that still need to happen.

End with one verdict: **PASS** (all applicable checks passed, no blocking findings), **FAIL**, or **INCOMPLETE** (something relevant could not be verified).
