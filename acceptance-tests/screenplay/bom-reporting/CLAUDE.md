# Report lists and their exports

For the features in `specs/bom-reporting/`, their steps, `screenplay/bom-reporting/` and the two report page objects. The
header comment of each module gives its doors.

- **UI** for everything the reports show, **HTTP** for the preconditions, reviews included, and for who may read the
  standard BOM report.
- **Two flags tell the reports apart**, because the sentences are the same: `common/report-context.ts` and
  `common/daily-bom-list-context.ts`. Every background sets what its sentences read, so a new one does too.

## Backgrounds

- A row's time and author can't be sent: they come from the clock and the session, so each row freezes the one and logs
  its author in after that.
- **«تاریخ و زمان ثبت» is registered as UTC**, matching the browser's zone, which the free range picks in. A shift is a
  span of Tehran time, so a scenario that filters by shifts registers it as Tehran time instead, or 16:45 would land in
  the night.
- **The order of a table's rows matters**: it is the order of the MI's lines, and so of the export's columns.
- **exporting-bom's standard weights are read ahead.** «… با مجموع وزن مواد اولیه N …» comes after daily BOMs that already
  lock the standard BOM, so a `Before` hook reads the totals off the pickle, the background registers with them and the
  step only checks.
- «CAT6-01» is a code from before the automatic ones, and 0.4237 a weight no registration can store now. Both come
  through the test-only `testing/*/legacy-*` endpoints.
- **reporting-bom-persian-digits is a file of its own** because reporting-bom's background registers daily BOMs that
  would match its searches.

## The pages

- **An export "of the same list" must not navigate again**, or the filter it is about is lost.
- **An unfiltered field's filter opens with nothing ticked**, so to leave one value out, tick «انتخاب همه» first.
- **Wait for a row's button by presence**: the table scrolls sideways, and what is clipped never becomes visible.
- The export's «توضیحات مدیریت» is compared without its edit headings: that scenario is older than the headings and
  states neither their reason nor their time. Every other column is compared exactly.
