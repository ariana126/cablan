# Architecture Decision Records

This folder holds the architecture decisions that shape Cablan, one file per decision. Each ADR
records **why**, not only what: you can recover *how* by reading the code, but never *why*.
ADRs 0001–0012 share one older format and stay as they are; later ones use the template that suits
the decision.

| # | Title | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-architecture-characteristics.md) | Auditability, simplicity and agility are the driving characteristics | Accepted |
| [0003](0003-modular-monolith.md) | Use a modular monolith | Accepted |
| [0004](0004-module-owned-data-and-snapshot-copies.md) | One database, tables owned per module, snapshots copied across modules | Accepted |
| [0005](0005-synchronous-in-process-communication.md) | Synchronous in-process communication between modules | Accepted |
| [0006](0006-govern-architecture-with-fitness-functions.md) | Govern the architecture with automated fitness functions | Accepted |
| [0007](0007-transactional-audit-trail.md) | Write audit entries in the same transaction as the change | Accepted |
| [0008](0008-split-boms-by-responsibility.md) | Split the `boms` module into capture, reporting and deviation analysis | Superseded by 0009 |
| [0009](0009-module-structure.md) | Six flat modules, one per domain concept | Accepted |
| [0010](0010-promote-through-environment-branches.md) | Promote through environment branches, building each image once | Accepted |
| [0011](0011-manufacturing-information-owns-the-recipe.md) | The MI owns the recipe; standard BOMs are successive measuring standards under it | Accepted |
| [0012](0012-finance-module-sales-data-port-and-toggle.md) | Finance is one isolated module that reads Nosa live through ports, behind a startup toggle | Accepted |

ADRs 0001–0006 are recorded retroactively: they describe decisions the code already embodies.
ADRs 0007 and 0009 were accepted on 2026-10-15. 0007 has since been implemented; 0009 is partly
implemented (the `manufacturing-instructions` rename and the `products` merge are done; the
`access-control` module is still to come). 0008 was superseded by 0009 before it was decided.

## Writing a new ADR

Use the `ariana-skills:architecture-decision-record-skill` skill. Pick the template that suits the
decision from the skill's own table, without asking; when unsure, use Nygard. Whichever it is:

- **When:** only for a decision that passes [0001](0001-record-architecture-decisions.md)'s test, even
  if another skill says to record every decision.
- **File:** `NNNN-short-kebab-title.md` in this folder, titled `# NNNN. Title`, with the next number,
  and a row in the table above.
- **Always include**, adding what the template lacks:
  - the status and its date, such as `Accepted, 2026-12-27`;
  - the alternatives considered, and why they lost;
  - the consequences, good and bad;
  - how we will know the decision is being followed, preferably by an automated check
    ([0006](0006-govern-architecture-with-fitness-functions.md)).
- **Reversing one:** never edit an ADR to reverse it. Write a new one whose status says
  `Supersedes NNNN`, and set the old one's to `Superseded by NNNN`.
