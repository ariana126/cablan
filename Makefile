.DEFAULT_GOAL := help
MAKEFLAGS += --no-print-directory

# Subprojects, in start-up order: the frontend and the acceptance suite both talk to a live backend.
PROJECTS := backend frontend acceptance-tests

# The ID of `make maintenance-dismiss`, taken literally. Make expands a variable of its command line on its way to the
# environment, so ID='$(shell …)' would run. No recipe may contain $(ID): the script reads the environment.
ifeq ($(origin ID),command line)
export override ID := $(value ID)
endif

# On a machine that sets CABLAN_HEAVY_CHECKS_IN_CI the heavy checks run only in GitHub Actions. Each
# subproject refuses its own heavy targets; the root refuses its composite ones up front too, so the
# refusal names a target that exists here and nothing starts before it.
REFUSE_HEAVY = @if [ -n "$(CABLAN_HEAVY_CHECKS_IN_CI)" ]; then echo "make $@ runs in GitHub Actions on this machine (CABLAN_HEAVY_CHECKS_IN_CI is set). Dispatch CI on your wip branch: gh workflow run ci.yml --ref wip/<slug>. To run it here anyway: CABLAN_HEAVY_CHECKS_IN_CI= make $@" >&2; exit 1; fi

.PHONY: help setup up down restart build ps lint fix-lint lint-styles fix-lint-styles format fix-format lint-architecture lint-swagger generate-swagger lint-api-contract sync-api-contract lint-accessibility run-unit-tests test-acceptance-scope acceptance-scope test-board-advance board-advance run-record run-index test-run-records maintenance-facts maintenance-check maintenance-findings maintenance-dismiss test-maintenance run-integration-tests run-acceptance-tests run-guardrails fix-violations render-living-documentation open-living-documentation migrate reset promote-staging promote-production FORCE

help: ## Show available commands
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-28s\033[0m %s\n", $$1, $$2}'
	@echo ""
	@echo "  Run a single project's target with <project>/<target>, e.g. make backend/sh"
	@echo "  Projects: $(PROJECTS)"

setup: ## Create each project's env files from their .example counterparts
	@for p in $(PROJECTS); do $(MAKE) -C $$p setup || exit $$?; done

up: ## Cold start: build (if needed) and start every project, waiting until the backend is healthy
	@for p in $(PROJECTS); do $(MAKE) -C $$p up || exit $$?; done

down: ## Stop and remove every container
	@for p in $(PROJECTS); do $(MAKE) -C $$p down || exit $$?; done

restart: down up ## Restart everything

build: ## Rebuild every image
	@for p in $(PROJECTS); do $(MAKE) -C $$p build || exit $$?; done

ps: ## Show the status of every container, across all projects
	@docker ps -a --filter name=cablan- --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'

lint: ## ESLint check across every project (read-only, no changes)
	@for p in $(PROJECTS); do $(MAKE) -C $$p lint || exit $$?; done

fix-lint: ## ESLint + auto-fix across every project
	@for p in $(PROJECTS); do $(MAKE) -C $$p fix-lint || exit $$?; done

# Frontend-only, like lint-accessibility: no other project has a stylesheet. This is the design
# system's gate — it fails on any hand-authored colour, spacing, radius or type value, which the
# frontend must take from Angular Material's --mat-sys-* tokens (and --cablan-space-* for spacing,
# which Material does not ship). See frontend/stylelint.config.js.
lint-styles: ## Check the frontend uses only design-system tokens, never literal values
	@$(MAKE) -C frontend lint-styles

fix-lint-styles: ## stylelint + auto-fix across the frontend
	@$(MAKE) -C frontend fix-lint-styles

format: ## Prettier check across every project (read-only, no changes)
	@for p in $(PROJECTS); do $(MAKE) -C $$p format || exit $$?; done

fix-format: ## Prettier auto-format across every project
	@for p in $(PROJECTS); do $(MAKE) -C $$p fix-format || exit $$?; done

lint-architecture: ## Check the backend's DDD + CQRS layer boundaries
	@$(MAKE) -C backend lint-architecture

lint-swagger: ## Check the backend's committed OpenAPI spec matches the code
	@$(MAKE) -C backend lint-swagger

generate-swagger: ## Regenerate the backend's OpenAPI spec
	@$(MAKE) -C backend generate-swagger

# The frontend generates its API client from its own copy of the spec, so that it stays a
# standalone project — nothing under frontend/ ever reaches into backend/. That copy is what
# these two targets maintain, and this is the only file in the repo allowed to name both
# projects. lint-swagger already proves backend/docs/openapi.json matches the backend code, so
# this only has to prove the copy matches that file: a plain cmp, no container, no Node.
lint-api-contract: ## Check the frontend's copy of the OpenAPI spec matches the backend's
	@cmp -s backend/docs/openapi.json frontend/api/openapi.json \
	  || { echo "frontend/api/openapi.json is stale — run 'make sync-api-contract'"; exit 1; }

sync-api-contract: ## Copy the backend's OpenAPI spec into the frontend
	@cp backend/docs/openapi.json frontend/api/openapi.json

# Frontend-only, like lint-architecture and lint-swagger are backend-only: no other project
# renders a page. Unlike every other check here it needs the app up, because axe grades the
# rendered DOM — that is what makes colour contrast checkable at all.
lint-accessibility: ## Check the frontend passes axe's WCAG A/AA rules on every route
	@$(MAKE) -C frontend lint-accessibility

migrate: ## Apply Prisma migrations against the running backend
	@$(MAKE) -C backend npm db:migrate

run-unit-tests: ## Run the backend and frontend unit tests (no running stack needed)
	@$(MAKE) -C backend run-unit-tests
	@$(MAKE) -C frontend run-unit-tests
	@$(MAKE) test-acceptance-scope
	@$(MAKE) -C acceptance-tests setup
	docker compose -f acceptance-tests/docker-compose.yml run --rm check node --test scripts/check-steps.test.mjs
	@$(MAKE) test-board-advance
	@$(MAKE) test-run-records
	@$(MAKE) test-maintenance

# Scoped acceptance runs (design: docs/superpowers/specs/2026-12-09-scoped-acceptance-ci-design.md).
# The selector lives at the root because its map names all three projects. It runs on Node's
# built-ins in the same Node image the projects use, so it needs no project's node_modules.
SCOPE_NODE = docker run --rm -i -v "$(CURDIR)":/repo -w /repo node:24-bookworm-slim node
BASE ?= origin/main

test-acceptance-scope: ## Run the acceptance-scope selector's tests
	@$(SCOPE_NODE) --test 'scripts/acceptance-scope/*.test.mjs'

# Changed files = the working tree (committed, staged, unstaged and untracked) against the merge base
# with BASE. --no-renames lists a moved file under both paths, so moving one out of shared code can't
# shrink the floor. CHECK given (even empty) verifies a selection against the floor instead.
acceptance-scope: ## Print the acceptance areas the current changes must run (BASE=origin/main; CHECK="areas" verifies a selection)
	@base=$$(git merge-base $(BASE) HEAD) || exit 1; \
	{ git diff --name-only --no-renames "$$base"; git ls-files --others --exclude-standard; } \
	  | $(SCOPE_NODE) scripts/acceptance-scope/acceptance-scope.mjs $(if $(filter undefined,$(origin CHECK)),,--check "$(CHECK)")

# Deploys move their cards on the Cablan Tasks board (design:
# docs/superpowers/specs/2026-12-19-deploys-update-board-design.md). A card in FROM moves to TO when
# a commit in SHA's history names its issue (#n) and no commit on PENDING_REF that SHA lacks does
# (newer work on the issue isn't deployed yet). The two logs reach the script split by a NUL. deploy-staging.yml and deploy.yml call this once
# their deploy succeeded, with GH_TOKEN set to the PROJECT_BOARD_TOKEN secret; without a token it
# only warns. DRY_RUN=1 prints what would move. Node built-ins only, like the selector above.
BOARD_OWNER ?= ariana126
BOARD_PROJECT ?= 7
BOARD_REPO ?= ariana126/cablan
PENDING_REF ?= origin/main

test-board-advance: ## Run the board-advance script's tests
	@$(SCOPE_NODE) --test 'scripts/board-advance/*.test.mjs'

board-advance: ## Move a deploy's cards on the board (SHA=<sha> FROM="<column>" TO="<column>"; DRY_RUN=1 to preview)
	@if [ -z "$(SHA)" ] || [ -z "$(FROM)" ] || [ -z "$(TO)" ]; then \
	  echo 'usage: make board-advance SHA=<sha> FROM="<column>" TO="<column>" [DRY_RUN=1]' >&2; exit 2; fi
	@git rev-parse --quiet --verify "$(SHA)^{commit}" >/dev/null || { echo "board-advance: no commit $(SHA)" >&2; exit 2; }
	@git rev-parse --quiet --verify "$(PENDING_REF)^{commit}" >/dev/null || { echo "board-advance: no commit $(PENDING_REF) (git fetch?)" >&2; exit 2; }
	@{ git log "$(SHA)" --format=%B && printf '\0' && git log "$(SHA)..$(PENDING_REF)" --format=%B; } \
	  | docker run --rm -i -e GH_TOKEN -v "$(CURDIR)":/repo -w /repo node:24-bookworm-slim \
	    node scripts/board-advance/board-advance.mjs --owner "$(BOARD_OWNER)" --project "$(BOARD_PROJECT)" \
	    --repo "$(BOARD_REPO)" --from "$(FROM)" --to "$(TO)" $(if $(DRY_RUN),--dry-run)

# One record per feature of how its build went (design:
# docs/superpowers/specs/2026-12-27-run-records-design.md). `gh` runs on the host, so no token enters
# the container. Claude Code names a project's transcript folder after the main checkout's path, which
# holds the git folder that every worktree shares. The transcripts are mounted only when they exist
# (Docker would create the folder as root), and --user leaves the record owned by you.
run-record: ## Create or refresh a feature's run record (PLAN=<plan file> BRANCH="<branch> ...")
	@if [ -z "$(PLAN)" ] || [ -z "$(strip $(BRANCH))" ]; then \
	  echo 'usage: make run-record PLAN=<plan file> BRANCH="<branch> ..."' >&2; exit 2; fi
	@common=$$(git rev-parse --path-format=absolute --git-common-dir) || exit 1; \
	prefix=$$(printf '%s' "$${common%/*}" | sed 's/[^A-Za-z0-9]/-/g'); \
	transcripts="$${CLAUDE_CONFIG_DIR:-$$HOME/.claude}/projects"; \
	set --; if [ -d "$$transcripts" ]; then set -- -v "$$transcripts":/transcripts:ro; fi; \
	for b in $(BRANCH); do \
	  runs=$$(gh run list --branch "$$b" --limit 100 \
	    --json databaseId,workflowName,conclusion,status,createdAt,startedAt,updatedAt) && printf '%s\n' "$$runs" || echo unavailable; \
	done | docker run --rm -i --user "$$(id -u):$$(id -g)" "$$@" -v "$(CURDIR)":/repo -w /repo node:24-bookworm-slim \
	  node scripts/run-records/run-record.mjs --plan "$(subst $(CURDIR)/,,$(PLAN))" $(foreach b,$(BRANCH),--branch "$(b)") \
	  --transcripts /transcripts --project-prefix "$$prefix"

run-index: ## Rebuild the table that compares the run records
	@docker run --rm --user "$$(id -u):$$(id -g)" -v "$(CURDIR)":/repo -w /repo node:24-bookworm-slim \
	  node scripts/run-records/run-index.mjs

test-run-records: ## Run the run-records scripts' tests
	@$(SCOPE_NODE) --test 'scripts/run-records/*.test.mjs'

# The scripts' part of a weekly maintenance round (design:
# docs/superpowers/specs/2026-12-28-maintenance-report-design.md); the maintenance-report skill runs both. The
# Node image has no git, gh or docker, so run-host.sh and run-tools.sh call those here and leave files in
# .tmp/maintenance/. They run at the same time: only run-tools.sh starts heavy containers, two at most. The first
# call of collect.mjs also stops the round before those minutes when its result couldn't be used. Both scripts run
# in the background, where only TERM reaches them, so the trap passes a Ctrl-C on.
MAINTENANCE_NODE = docker run --rm -i --user "$$(id -u):$$(id -g)" -v "$(CURDIR)":/repo -w /repo

maintenance-facts: ## Write a maintenance round's facts and compare them with the last round (about 5 minutes)
	@since=$$($(MAINTENANCE_NODE) node:24-bookworm-slim node scripts/maintenance/collect.mjs --start) || exit 1; \
	common=$$(git rev-parse --path-format=absolute --git-common-dir) || exit 1; \
	prefix=$$(printf '%s' "$${common%/*}" | sed 's/[^A-Za-z0-9]/-/g'); \
	transcripts="$${CLAUDE_CONFIG_DIR:-$$HOME/.claude}/projects"; \
	set --; if [ -d "$$transcripts" ]; then set -- -v "$$transcripts":/transcripts:ro; fi; \
	host=; tools=; trap 'trap "" INT TERM; kill $$host $$tools 2>/dev/null; wait; exit 130' INT TERM; \
	scripts/maintenance/run-host.sh "$$since" >/dev/null & host=$$!; \
	scripts/maintenance/run-tools.sh >/dev/null & tools=$$!; \
	wait $$host; host_code=$$?; wait $$tools && [ $$host_code = 0 ] || { echo 'maintenance-facts: stopped, no facts were written' >&2; exit 1; }; \
	trap - INT TERM; \
	$(MAINTENANCE_NODE) "$$@" node:24-bookworm-slim node scripts/maintenance/collect.mjs \
	  --transcripts /transcripts --project-prefix "$$prefix"

# Changed files = everything that differs from the merge base with BASE, staged or not, and untracked files. They
# go through files, so that a git command that fails stops the check instead of hiding a change. The check reads
# the disk, so it also gets what is staged and what isn't: a file in both lists would be committed unread. A push
# publishes every commit, so it gets the patches of those since the merge base too, their messages, and every path
# they touch. findings.md at the merge base shows whether a row was lost or a dismissed one changed.
maintenance-check: ## Check that a maintenance round may land: its files, its report and no secrets (BASE=origin/main)
	@mkdir -p .tmp/maintenance; \
	base=$$(git merge-base $(BASE) HEAD) || exit 1; \
	{ git diff --name-only --no-renames -z "$$base" && git diff --cached --name-only --no-renames -z "$$base" \
	  && git ls-files --others --exclude-standard -z; } >.tmp/maintenance/changed-files || exit 1; \
	git diff --cached --name-only --no-renames -z >.tmp/maintenance/staged-files || exit 1; \
	{ git diff --name-only --no-renames -z && git ls-files --others --exclude-standard -z; } \
	  >.tmp/maintenance/unstaged-files || exit 1; \
	git diff --name-only --no-renames -z "$$base" HEAD >.tmp/maintenance/committed-files || exit 1; \
	git -c core.quotePath=false log -p -m --full-history --unified=0 --text --no-renames --no-color --no-ext-diff \
	  --no-textconv --no-show-signature --src-prefix=a/ --dst-prefix=b/ --format=%x00%H "$$base..HEAD" \
	  -- docs/maintenance >.tmp/maintenance/committed-patches || exit 1; \
	git -c core.quotePath=false log -m --name-only --no-renames --no-color --no-show-signature \
	  --format='%x00%H%n%B%n%x01' "$$base..HEAD" >.tmp/maintenance/commits || exit 1; \
	before=$$(git ls-tree --name-only "$$base" -- docs/maintenance/findings.md) || exit 1; \
	{ [ -z "$$before" ] || git show "$$base:$$before"; } >.tmp/maintenance/findings-before || exit 1; \
	$(MAINTENANCE_NODE) node:24-bookworm-slim node scripts/maintenance/run-check.mjs

# For Cablan Director, which reads the JSON and calls the dismissal (design:
# docs/superpowers/specs/2026-12-29-maintenance-findings-commands-design.md). Nothing else may go to standard output.
maintenance-findings: ## Print the open maintenance findings and what needs the owner, as JSON
	@$(MAINTENANCE_NODE) node:24-bookworm-slim node scripts/maintenance/run-findings.mjs

maintenance-dismiss: ## Dismiss a maintenance finding and push that to main (ID=<id>; needs a clean, detached worktree)
	@scripts/maintenance/dismiss.sh

# The Node image has no git, so the shell test runs here, in temporary repositories.
test-maintenance: ## Run the maintenance report scripts' tests
	@$(SCOPE_NODE) --test 'scripts/maintenance/*.test.mjs'
	@scripts/maintenance/dismiss.test.sh

# Backend-only, like lint-architecture. Unlike the other backend checks it needs a database, so it
# starts the backend test stack — the same one run-acceptance-tests drives — and migrates it.
run-integration-tests: ## Run the backend integration tests against the test stack's database
	$(REFUSE_HEAVY)
	@$(MAKE) -C backend run-integration-tests

# The three test images build in parallel first: no build depends on another, and building them
# one after another was ~6.5 min of every CI run. Output is grouped per project, so each build's log
# lands as one block. Start-up then stays ordered — the frontend and the suite talk to the backend
# — and each `up --build` finds its image already built. A failed build stops here, before any start.
# ACCEPTANCE_SHARD (optional, e.g. 2/6) runs only that share of the selected scenarios; CI splits the
# suite into 6 parallel jobs with it. Empty runs every selected scenario.
run-acceptance-tests: ## Start the test environment if needed, then run the BDD acceptance suite
	$(REFUSE_HEAVY)
	@$(MAKE) -j3 --output-sync=target backend/test-build frontend/test-build acceptance-tests/build
	@$(MAKE) -C backend test-up
	@$(MAKE) -C frontend test-up
	@$(MAKE) -C acceptance-tests up
	@$(MAKE) -C acceptance-tests run ACCEPTANCE_PATHS="$(ACCEPTANCE_PATHS)" ACCEPTANCE_SHARD="$(ACCEPTANCE_SHARD)"

# One recipe line per gate, not prerequisites: prerequisites are free to run in parallel
# under -j, and the cheapest-first ordering is the whole point. Make already stops at the
# first failing line, so no `|| exit $$?` is needed.
# Under CABLAN_HEAVY_CHECKS_IN_CI it refuses up front, rather than spending minutes on the cheap checks
# only to stop at the first heavy one.
run-guardrails: ## Run every check CI enforces, cheapest first
	$(REFUSE_HEAVY)
	@$(MAKE) lint-api-contract
	@$(MAKE) format
	@$(MAKE) lint-styles
	@$(MAKE) lint
	@$(MAKE) lint-architecture
	@$(MAKE) lint-swagger
	@$(MAKE) run-unit-tests
	@$(MAKE) run-integration-tests
	@$(MAKE) lint-accessibility
	@$(MAKE) run-acceptance-tests ACCEPTANCE_PATHS= ACCEPTANCE_SHARD=  # always the whole suite, even if either is exported

# Recipe lines, not prerequisites, for the same reason as run-guardrails: order matters and
# prerequisites may run in parallel under -j. In the backend and acceptance-tests ESLint embeds
# Prettier, so fix-lint converges on its own there and fix-format only re-checks; the frontend
# wires the two separately, so fix-format is what actually formats it and has to run after
# fix-lint. fix-lint-styles sits between them for the same reason: stylelint --fix rewrites
# declarations, and Prettier has to be the last thing to touch a stylesheet. Note it fixes far
# less than the other two — the token rules are deliberately not auto-fixable, since there is no
# way to guess which token a literal meant. The spec is generated last, from fixed source, and
# the frontend's copy is taken from that freshly generated spec.
fix-violations: ## Apply every fix the guardrails would otherwise demand
	@$(MAKE) fix-lint
	@$(MAKE) fix-lint-styles
	@$(MAKE) fix-format
	@$(MAKE) generate-swagger
	@$(MAKE) sync-api-contract

render-living-documentation: ## Render the living documentation from the last acceptance run
	@$(MAKE) -C acceptance-tests render-living-documentation

open-living-documentation: ## Render the living documentation and open it in the browser
	@$(MAKE) -C acceptance-tests open-living-documentation

reset: ## Stop everything and wipe the database volume
	@$(MAKE) -C acceptance-tests down
	@$(MAKE) -C frontend down
	@$(MAKE) -C backend reset

# Passthrough: `make backend/sh`, `make acceptance-tests/run`, `make backend/ps`, ...
# FORCE keeps these from being mistaken for files, since e.g. acceptance-tests/target exists.
backend/%: FORCE
	@$(MAKE) -C backend $*

frontend/%: FORCE
	@$(MAKE) -C frontend $*

acceptance-tests/%: FORCE
	@$(MAKE) -C acceptance-tests $*

# The staging environment on the team server (`make staging/deploy IMAGE_TAG=...`, `make staging/ps`).
# Not in PROJECTS: nothing above ever starts, lints or tests it.
staging/%: FORCE
	@$(MAKE) -C deploy/staging $*

# Promotion through the environment branches (main → staging → production). The only root targets
# with logic of their own rather than a delegation. Each pushes the *remote* tip after a fetch, so a
# stale local branch can't be promoted, and a plain (non-force) push refuses anything that isn't a
# fast-forward. See docs/deployment.md.
promote-staging: ## Fast-forward origin/staging to origin/main (triggers CI, then the staging deploy)
	git fetch origin
	git push origin origin/main:refs/heads/staging

promote-production: ## Fast-forward origin/production to origin/staging (triggers the Hamravesh deploy)
	git fetch origin
	git push origin origin/staging:refs/heads/production

FORCE:
