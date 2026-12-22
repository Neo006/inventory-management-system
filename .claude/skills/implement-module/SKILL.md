---
name: implement-module
description: End-to-end workflow for implementing a complete module or roadmap phase of this project (for example authentication, products, stock operations or a frontend feature). Not for small fixes or isolated tasks.
argument-hint: <module or roadmap phase>
---

# Implement a module

Module to implement: $ARGUMENTS

If no module is named, ask which one. If the request is a small isolated change, do it normally instead of running this workflow.

CLAUDE.md governs everything below. This skill only sets the order of work.

## 1. Analyze

- Read the parts of `docs/` that cover this module, including its phase and completion criteria in `docs/development-roadmap.md`.
- Inspect the existing code, schema, scripts and `git status`. Leave unrelated uncommitted changes alone.
- Identify dependencies on modules that do not exist yet.
- Surface conflicts or gaps in the documentation now, before writing code.

## 2. Plan

Post a short plan: scope, files to create or change, technical decisions, risks, and the tests that will prove the completion criteria. Then continue without waiting for approval, unless a stop condition applies.

## 3. Implement

Work through the whole module in coherent increments, type checking as you go. Do not pause for approval between routine steps.

## 4. Test

Write tests for the business rules, validation, authorization and failure paths of the module, not only the success path.

## 5. Verify and review

Run the `quality-gate` skill on the changed files. It decides which review agents to use.

## 6. Fix

Fix the failures and findings that are in scope, then rerun the affected checks. Do not weaken tests or TypeScript settings to make them pass. If the same failure survives several attempts, report it instead of working around it.

## 7. Report

Use the format in CLAUDE.md section 17, step 5. Include the quality-gate results, unresolved findings and any completion criteria not met. Do not commit or push unless the user asks.

## Stop and ask

Stop before doing any of these outside the already approved scope:

- changing requirements, business rules or RBAC permissions;
- changing architecture or the technology stack;
- changing the database schema or adding a migration;
- changing API contracts;
- adding a dependency;
- editing documentation;
- any destructive database, file or git operation.

State the conflict, the options and your recommendation. Continue with any work that does not depend on the answer.
