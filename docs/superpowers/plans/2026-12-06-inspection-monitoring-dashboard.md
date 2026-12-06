# Inspection monitoring dashboard — plan (issue #145)

Design: `docs/superpowers/specs/2026-12-06-inspection-monitoring-dashboard-design.md`.
Feature: `acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature`.

## Pinned contract

`GET /qc-executions/dashboard` — roles SystemAdmin, Management, FactoryManager (the QC manager
roles), 403 otherwise.

Query (all optional): `period` (`24h` | `7d` | `30d`), `from`, `to` (ISO 8601 instants, inclusive),
`equipmentId`, `activityId`, `performedById` (UUIDs), `trackingNumber` (same matching as
`GET /qc-executions`). An empty value is no value. No range at all = `period=24h`. Errors, all
400 `validation-error` with the field named: `period` given together with `from`/`to` → `period`;
`from` without `to` → `to`, `to` without `from` → `from`; `from` after `to` → `from`; a bad
`period` value → `period`.

200 body (`QcDashboardDto`):

```ts
{
  from: string;              // ISO, the applied range start
  to: string;                // ISO, the applied range end (now, for a period)
  summary: {
    equipmentWithVisitsCount: number;
    visitCount: number;
    activityCount: number;   // records
    inspectorCount: number;
  };
  equipment: Array<{          // order: lastVisitAt desc, then no-visit ones by name
    equipmentId: string;
    equipmentName: string;
    retired: boolean;
    visitCount: number;
    activityCount: number;
    lastVisitAt: string | null;
    lastInspectorName: string | null;
    minutesSinceLastVisit: number | null;    // to − lastVisitAt
    averageIntervalMinutes: number | null;   // null with < 2 visits; Math.round
    maxIntervalMinutes: number | null;
    activities: Array<{       // assigned now ∪ recorded in the filtered set; only the
      activityId: string;     // filtered activity when activityId is given; by name
      activityName: string;
      count: number;
      lastPerformedAt: string | null;
      averageIntervalMinutes: number | null; // between consecutive records of this
      maxIntervalMinutes: number | null;     // activity on this equipment, < 2 → null
    }>;
  }>;
  inspectors: Array<{         // order: lastVisitAt desc
    performedById: string;
    performedByName: string;  // the latest record's snapshot
    equipmentCount: number;   // distinct
    visitCount: number;
    activityCount: number;
    firstVisitAt: string;
    lastVisitAt: string;
  }>;
  visits: Array<{             // newest first
    visitId: string;          // submissionId, or the record's id when it has none
    equipmentId: string;
    equipmentName: string;
    performedById: string;
    performedByName: string;
    performedAt: string;      // earliest record of the visit
    trackingNumber: string;
    minutesSincePreviousVisit: number | null; // previous surviving visit of the same equipment
    executions: Array<{       // the visit's surviving records, by activity name
      executionId: string;
      activityId: string;
      activityName: string;
      notes: string | null;
    }>;
  }>;
}
```

Listed equipment: (not retired ∧ ≥ 1 assignment now ∧ equipment filter ∧ (no activity filter ∨
that activity assigned)) ∨ ≥ 1 surviving visit. Surviving = matches every filter and lies in
[from, to].

## QA (`qa-engineer`)

1. Step definitions for the feature in `step-definitions/quality-control/inspection-monitoring-dashboard.steps.ts`,
   reusing what exists: the background steps, «… با هم ثبت کرده باشد» (with and without
   time/«اما نتیجه …»), «همان ثبت را دوباره فرستاده باشد», «… ثبت کرده باشد» single records,
   «اکنون … باشد», «… وارد سیستم شده باشد», the deletion `When` from qc-execution-history,
   retirement and unassignment preconditions. Check with `--dry-run` before defining anything.
2. New: «مراجعات زیر ثبت شده باشند» (each row one submission by the persona at that Tehran time,
   fresh `submissionId`, the clock frozen first; «، »-separated activities), the legacy «پیش از
   امکان ثبت با هم، … جداگانه ثبت شده باشند» (single-activity route, same minute), the view `When`
   with its variants (no range, «با بازه "A" تا "B"», «… و بازرس "X"», «… و فعالیت "Y"», «با بازه
   "24 ساعت اخیر"» → `period=24h`), and the `Then`s reading the noted response; the post-delete
   `Then`s query the dashboard themselves. Durations written like `intervalLabel`; «قابل محاسبه
   نیست» for null, «بدون ثبت در این بازه» for a null last visit. Ids resolved via
   `GET /qc-executions/filter-options` or existing helpers.
3. Door: **API throughout** (see design). Update `acceptance-tests/CLAUDE.md`'s door table.

## Backend (`backend-engineer`)

1. Domain: `domain/qc-dashboard.ts` — pure function(s) building visits and every figure from
   records + listed equipment + range; exhaustive unit spec (one case per Gherkin rule).
2. Application: `GetQcDashboardQuery` / handler; reader port(s) for the filtered records (with
   `submissionId`, performer, notes, activity name, equipment name) and the equipment/assignment
   catalog; range resolution (period vs from/to against the `Clock`), validation errors as above.
3. Infrastructure: route on `QcExecutionController` (declared before any `:id` route), query DTO,
   response DTOs with Swagger decorators, Prisma reader; `make generate-swagger`.
4. Docs: the maintenance module CLAUDE.md's endpoint table and Production QC section.

## Frontend (`frontend-engineer`)

1. `core/`: a gateway method for the dashboard (generated client), keep the existing history and
   filter-options calls.
2. `features/qc-executions/`: the dashboard page per the design's UI scope; rename route title,
   heading and menu item to «پایش بازرسی حین تولید»; keep the per-record history and its delete.
3. Unit specs; the route in `a11y/accessibility.spec.ts` (already there — re-check both schemes);
   `make lint-styles` clean.
