# Upgrade the frontend to Angular 22 and clear its audit findings

Plan: [2026-12-29-upgrade-angular-22](../plans/2026-12-29-upgrade-angular-22.md).
Source: the [maintenance report of 29 December 2026](../../maintenance/reports/2026-12-29.md), finding
`security-audit-frontend-vite-a8bcbe33` and the other `security-audit-frontend-*` findings (34 packages,
`docs/maintenance/facts/2026-12-29.json`).

## Intent

The frontend is on Angular 21 (`frontend/package.json`: `@angular/*` `^21.2`, `@angular/build` and `@angular/cli`
21.2.19, `angular-eslint` 21.4.0). `npm audit` lists 34 vulnerable packages. Nine of them can only be fixed by
`@angular/build` or `@angular/cli` 22.3.2, a major upgrade: among them `vite` 7.3.6 (critical, remote code execution
on a network-exposed dev server) and `piscina` (critical, prototype pollution to remote code execution), and also
`undici`, `domutils`, `css-what`, `semver`, `@modelcontextprotocol/sdk`, `minimatch` and `zod`. The other ~25,
including production ones in `@angular/core`, `compiler`, `common`, `router`, `dompurify` and `parse5`, are marked
"npm audit fix solves it".

What the stakeholder agreed: the framework and its companion tools, the Jalali calendar included, go to the new
version, and the other ready-made components to their fixed versions; pages must look and work as before. Checked by:
all automated tests, business scenarios and accessibility included, pass as before; pages look the same on phone and
desktop and the Jalali calendar works; the next maintenance report no longer shows this area's holes.

## Goals

- The whole Angular family on 22.x: `@angular/core`, `common`, `compiler`, `forms`, `platform-browser`, `router`,
  `compiler-cli`, `cdk`, `material`, `build`, `cli` (≥ 22.3.2), and `angular-eslint` 22.x.
- `ngx-material-date-fns-adapter` on its newest release that supports Angular 22. The installed 21.0.0 already
  declares `@angular/core` and `@angular/material` `^21.0.0 || ^22.0.0`, so it is not a blocker.
- Then `npm audit fix` (without `--force`), and `npm audit` in `frontend/` lists no findings. Any finding that remains
  is named in the report with the reason it can't be fixed.
- No visible or behavioural change: the unit tests, `make lint-accessibility` and the acceptance suite pass; the
  production build stays within its budgets.

## Non-goals

- The acceptance-tests project's own 7 audit findings, and the backend's.
- Adopting new Angular 22 features or APIs beyond what `ng update`'s migrations write.
- Re-vendoring the `angular-developer` skill (`frontend/.claude/skills/angular-developer/`); its statements ("v21 or
  newer") stay true.
- Promoting to staging or production.

## Anti-goals

- Raising the production budgets (`frontend/angular.json`, initial 1 MB error) to fit: `frontend/CLAUDE.md` forbids it.
- `npm audit fix --force`, `--legacy-peer-deps`, or `overrides` to silence a peer conflict.
- Changing the Jalali formats in `frontend/src/app/core/material/jalali-date-adapter.ts`, or any template or style,
  except where a migration or a removed API forces it.
- Weakening a lint rule, the design-system gate or a test to get green.

## Constraints

- Dependencies change in the frontend container (`frontend/CLAUDE.md`, "Commands and guardrails"); `package-lock.json`
  only through npm. The container runs as root: check ownership of `package.json`, `package-lock.json` and any file a
  migration wrote, and fix it before committing (lesson of 2026-12-28).
- After a dependency change, rebuild the shared image `cablan-frontend-dev` (`make frontend/build`); `up` renews the
  anonymous `node_modules` volume.
- The app is zoneless, uses Signal Forms (`@angular/forms/signals`, `[formField]`), the `@angular/build:unit-test`
  builder with Vitest and no `vitest.config.ts`. A migration that changes any of these must keep the rules of
  `frontend/CLAUDE.md`.
- The root `.mcp.json` runs `@angular/cli@21` for the docs-search MCP server; it goes to `@22` so search matches the
  installed major. It is a cross-cutting file, so the main session edits it.

## Approaches

1. **`ng update`, package group by group, then `npm audit fix`** (chosen). `ng update @angular/core@22 @angular/cli@22`,
   then `@angular/material@22` (brings `cdk`), then `angular-eslint@22`, each running its own migrations; then the
   date adapter; then `npm audit fix`. The migrations rewrite code for removed or renamed APIs, and each group can be
   checked before the next.
2. **Edit `package.json` versions by hand and `npm install`.** Faster to type, but skips the schematics' code
   migrations, so breakages surface as compile errors to fix by hand. Rejected.
3. **Force a patched `vite` under Angular 21 with `overrides`.** Considered and turned down by the technical person
   (option C): it runs `@angular/build` on an untested vite, and `npm audit` didn't offer such a fix. It also leaves
   `piscina` and the others open. Rejected.

## Technical decisions

- **Approach 1.**
- **Pin the Jalali calendar before the upgrade**, in a new `frontend/src/app/core/material/jalali-date-adapter.spec.ts`:
  through `provideJalaliDateAdapter()`, Material's `DateAdapter` formats 29 December 2026, 08:30 as `1405/10/08` and
  `08:30`, parses `1405/10/08` back to that date, and names month 10 `دی`. The existing
  `jalali-datetime-field.spec.ts` covers the field's behaviour, not the calendar arithmetic and the 24-hour clock. It
  is written and green on Angular 21 first, so it shows the upgrade changed nothing. If Angular 21 prints a value
  differently from these (Persian digits, say), the spec pins what 21 prints.
- **A visual before/after check by hand**, since no automated check compares rendering: screenshots of the same pages
  at 375 px and 1280 px, before and after, compared side by side. Material majors have changed styles before.
- **Update the text that names the version**: `frontend/CLAUDE.md` (line 3, "an Angular 21 app"; the zoneless rule,
  "Angular 21's default", if still true for 22) and `frontend/README.md` (the CLI version line).
- **Full acceptance run and the accessibility check**: the change touches every page.
- **No maintenance dismissal**: the next report's audit drops the fixed findings by itself.

## Decided by the technical person

- Upgrade Angular 21 → 22 (`@angular/build` and `@angular/cli` 22.3.2 and the rest of the Angular family,
  `angular-eslint`, `ngx-material-date-fns-adapter`), followed by `npm audit fix`, to close
  `security-audit-frontend-vite-a8bcbe33` and the other frontend audit findings. It is the last of the four security
  tasks from this report, kept separate because it is large. The loopback binding of the dev server (task
  `dev-server-loopback-only`) is done as well, not instead.

## Left to the builder

- The exact 22.x patch versions `ng update` picks, and TypeScript, `typescript-eslint` and `vitest` versions as far
  as Angular 22 requires them.
- Code changes a migration can't make, as long as they meet the anti-goals. If one would change behaviour or looks,
  or Angular 22 turns out to need a decision (a removed API the app relies on, a budget breach), stop and report it
  instead of landing.
