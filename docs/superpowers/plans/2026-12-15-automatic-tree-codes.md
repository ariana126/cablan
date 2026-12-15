# Automatic tree codes implementation plan

> **For agentic workers:** executed through `/develop-feature`: one agent per project, each taking
> its own section with `superpowers:test-driven-development`.

**Goal:** the system assigns two-digit codes to folders and products in the product tree.

**Architecture:** pure code selection in `ProductTreePlacement`, called by the existing handlers under
the existing parent locks; one SQL migration recodes existing nodes `tmp-<n>`; the Angular dialogs
drop or relax their code field.

**Tech stack:** NestJS + Prisma + Postgres 17, Angular 21 + Material, Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-15-automatic-tree-codes-design.md` — read it first.

## Global constraints

- Gherkin is read-only. User-facing text is Persian, RTL.
- Codes: `^(0[1-9]|[1-9][0-9])$` after trim and `toAsciiDigits`. Legacy codes: `tmp-<n>`, lowercase.
- Every commit says "Refs #148"; no closing keywords. Only the orchestrator commits.
- Work only in this worktree; own Compose stacks are named `<default>-i148`.

## Review focus

1. Two concurrent registrations under one parent get two different codes (integration).
2. A parent with 98 coded nodes plus `tmp` ones still accepts one more (unit).
3. Renaming a `tmp` node works without sending a code (unit; dialog spec).
4. Moving a node to the parent it already has keeps its code (unit, folder and product).
5. Migration with an existing node already coded `tmp-1`, nested folders and an in-use product
   (integration).

## Contract (binding field names)

```ts
POST  /api/products             { name, naming?, folderId?: string | null }            // no code → unchanged 201 body
POST  /api/product-folders      { parentId: string | null, name }                      // → 201 { id }
PATCH /api/products/:id         { name?, naming?, code?, folderId?, applyToRelatedRecords? }  → 204
PATCH /api/product-folders/:id  { name, code?, applyToRelatedRecords? }                → 204
POST  /api/product-folders/:id/move { parentId: string | null }                        → 204  // code reassigned
// other existing fields and every read DTO: unchanged
```

| Status | slug | extra | when |
|---|---|---|---|
| 400 | `validation-error` | field `code` | a sent code isn't `01`–`99` (empty included); any `code` on a POST |
| 409 | `product-tree-code-taken` | `code` | edit to a sibling's code (existing) |
| 409 | `product-tree-parent-full` | `folderId: string \| null` | register into or move to a full parent (**new**) |

Test stack only, no auth:

```ts
POST /api/testing/products/legacy-products    { name, code?: string, folderId?: string | null } → 201 { id }
POST /api/testing/products/legacy-folders     { name, code: string, parentId?: string | null }  → 201 { id }
POST /api/testing/products/tree-code-backfill (no body) → 204
```

## Backend

- [ ] **B1 value object.** `TreeNodeCode.fromString` accepts only two digits; `TreeNodeCode.fromStored(raw)`
  takes any non-empty text without `/`; `TreeNodeCode.ofNumber(n)`. Mappers use `fromStored`.
- [ ] **B2 placement.** `ProductTreePlacement.smallestFreeCode(siblings, parentId): TreeNodeCode`;
  throws `ProductTreeParentFull`. Tests: none → `01`; `01,03` → `02`; `02,04` → `01`; `01..99` →
  throws; `tmp-1` ignored; 98 codes plus `tmp` → the free one; the moved node itself excluded.
- [ ] **B3 handlers.** Register folder/product assign; edits keep the code when absent and check it when
  present; moves reassign; same parent keeps. A product without a code (legacy null) gets one when
  edited. `ProductFolderMoved`/`ProductMoved` carry previous and new code; audit handlers add the
  `code` line when it changed. In-use product move: `after.code` is the new full code.
- [ ] **B4 HTTP.** DTOs, problem mapping, OpenAPI regenerated.
- [ ] **B5 migration** `<ts after 20261207012903>_automatic_tree_codes` per the spec, and the test doors.
- [ ] **B6 integration specs** for review focus 1 and 5; module `CLAUDE.md`.

## QA

- [ ] Remove every `code` from product/folder `POST`s and forms, with `freshProductCode`/
  `freshFolderCode`; PATCHes stop sending the current code back. A step naming a code registers,
  reads the assigned code, and `PATCH`es only if it differs. Non-two-digit codes in other features
  (`CAT6-01`) go through `legacy-products`.
- [ ] Automate the new and changed scenarios; `tmp` and carry-over ones through the legacy doors.
- [ ] 99-node preconditions register in order (codes follow by themselves) and fit the 60 s step limit.

## Frontend

- [ ] Gateways: `code` gone from registration, optional on update.
- [ ] Folder and product create dialogs: no code field. Edit: «کد» prefilled, sent only when changed,
  validated only when changed («کد باید دو رقمی و از ۰۱ تا ۹۹ باشد.»). Folder changed in the
  product edit form: code field replaced by a note.
- [ ] Move dialog: no code field. `product-tree-parent-full` → alert naming the 99 limit.
- [ ] `buildProductTree` sorts folders and products together by code, `tmp-<n>` last and numerically,
  null last; a tie falls back to name. Folder pickers follow the same order.
