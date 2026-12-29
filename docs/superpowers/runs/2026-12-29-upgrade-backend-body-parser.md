---
schema: 1
feature: upgrade-backend-body-parser
spec: docs/superpowers/specs/2026-12-29-upgrade-backend-body-parser-design.md
plan: docs/superpowers/plans/2026-12-29-upgrade-backend-body-parser.md
issues: [194]
branches: ["wip/194-upgrade-backend-body-parser"]
outcome: landed
started: 2026-12-29T14:04:31.548Z
ended: 2026-12-29T15:56:46.470Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":3,"input_tokens":39,"output_tokens":7048,"cache_read_tokens":1907352,"cache_write_tokens":31098}
  backend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":91,"input_tokens":102,"output_tokens":25890,"cache_read_tokens":3755204,"cache_write_tokens":355208}
  general-purpose: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":1,"input_tokens":10,"output_tokens":4809,"cache_read_tokens":249934,"cache_write_tokens":75051}
ci:
  - {"run":52554403960,"workflow":"CI","result":"success","minutes":19}
fix_rounds: 0
---

# Run: upgrade-backend-body-parser

## Lessons

- The plan pinned a status (`< 500`) that nobody had measured, and it was stricter than its own spec. The agent rightly
  stopped, which cost a round. A plan that pins today's behaviour should run the request first.
- supertest's `.send(buffer)` with a JSON content type sends the Buffer's JSON text, not its bytes. A raw body needs
  `.serialize((bytes) => bytes)`; the plan's snippet left that out.
- A dependency update needs no running stack: throwaway containers of the image ran the spec on both versions.
- "Its own sub-dependencies" can be hoisted and shared. A plan for a lock change should ask who else uses them.
- CI caught nothing that the review had missed.

## Notes from the tasks

- The plan's `expect(response.status).toBeLessThan(500)` can't hold on either version: "Nest's `mapExternalException`
  turns only `SyntaxError` (and `URIError`, fastify-shaped errors) into an `HttpException`", so a corrupt gzip body is a
  500. The case asserts `not.toBe(201)` instead, as the spec keeps status codes unchanged.
- Existing behaviour, found on the way: a body over 1 MB and an unknown `Content-Encoding` also answer 500, not 413 and
  415, before and after. Worth a task of its own.
- The trailing-bytes case passes on 2.3.0 too: it is a liveness pin, not a reproduction of the advisory.
- `iconv-lite` 0.7.4 and `qs` 6.17.2 are hoisted, so other packages use them too, `tedious` (the Nosa driver) among
  them. No test connects to Nosa: check one finance page on staging after the promotion.
- From the review: 2.4.0 also reads `zstd` bodies on Node 22.15 and later. The 1 MB limit still applies after
  decompression.
- "The first full unit run had 6 failures, all 5 s timeouts in three finance HTTP specs at load near 29. The re-run on
  the same files passed."
- `CLAUDE.md` files changed: none needed.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-29-upgrade-backend-body-parser.md
Branch wip/194-upgrade-backend-body-parser, base cb0fa4668dc6eed0facb876c1271d02d8684f124
Preflight: one task, so no pairs. Task 1 against itself: files, tests and expectations agree.
Ruling: run jest/npm in throwaway containers of the image (own node_modules volume) instead of `make backend/up` + `make backend/sh` — no stack or ports needed, other work runs on this machine — costs nothing if wrong, CI runs the same specs.
Implementer: acd3ccc6dbd7374fe. First report BLOCKED: plan's `< 500` can't hold, app maps zlib errors to 500 on both versions.
Ruling: the trailing-bytes case asserts `not.toBe(201)` instead of the plan's `< 500` — the spec asks only for an answer plus a live app and says status codes stay as they are; same form as the over-1 MB case — costs a one-line test edit if wrong; the 500 itself becomes a follow-up note.
Task 1 committed b49d17fb. 
Ruling: one review serves as both task review and whole-branch review — the plan has one task, so both would read the identical two-file diff — costs a second look at the same diff if wrong.
