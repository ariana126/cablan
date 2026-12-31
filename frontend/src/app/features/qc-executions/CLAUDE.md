# Production QC: the shared rules, and recording after a scan

For `core/qc/` and the features `qc-activities`, `qc-equipment`, `qc-inspection` and `qc-executions`. The section
on recording also covers PM's daily list. The inspection page has more in
[qc-inspection](../qc-inspection/CLAUDE.md).

QC is a grouping of this app: the API keeps it in its maintenance module, on the same equipment.

Designs in `docs/superpowers/specs/`: `2026-11-16-production-qc-design.md`,
`2026-11-23-multi-activity-qc-recording-design.md`, `2026-11-24-qc-scan-only-recording-design.md`,
`2026-12-06-inspection-monitoring-dashboard-design.md`, `2026-12-19-pm-scan-only-recording-design.md`.

## Recording after a scan

QC (`qc-inspection/`) and PM (`pm-schedule/`) record the same way. PM reuses QC's scanner, scan messages and
stylesheet, so a change to those changes both.

- **Recording starts only from a scan**: it proves that the person stands at the machine. Offer no list to pick
  from and no way round a broken camera.
- **An unanswered sending may have recorded.** Its submission id is held in the page's checklist (`QcChecklist`,
  `PmChecklist`), not in the dialog, and is used again only for exactly the same choices and notes: QC's results,
  PM's ticks and operating hours. An id drawn in the dialog would record twice after «انصراف» and a new «ثبت».
- **The recording and sending dialogs open with `disableClose: true`** and handle Escape and the backdrop
  themselves; the sending one ignores both while it sends. Otherwise Material closes them with no result, and the
  page never learns what was recorded.
- **«بستن» means that the answer is on screen**, and browser tests wait for it. So these dialogs have no close
  button in their head (`[showClose]="false"`), the button is «انصراف» until then, and the recording dialogs
  leave with «پایان».
- **QC and PM differ on a refused row**: a QC activity's refusal can be sent again under the same id, while a PM
  item's is final. Only a PM sending with no answer offers «ارسال دوباره».
- **The camera sits behind `QrCameraScanner`**, a thin adapter that specs replace. It needs a secure context
  (HTTPS or localhost). The product holds no hook for tests.

## The equipment's QR (`core/qc/`)

- **`CABLAN-EQ:<uuid>` belongs to this app** (`equipment-qr.ts`): the API knows nothing of it. Stickers are already
  on the machines, so a new format must still read the old one.
- **`qrModules` reads each code back before it is printed**, because ZXing can't read about 5% of the codes it
  writes. Never print one that skipped this.
- The label's heading is drawn on a canvas: `jspdf` can't shape Persian.
- **Trap: headless Chromium saves a download with a non-ASCII name as `download`.** A real browser keeps the Persian
  name, so check the name there before calling it a bug.

## Rules

- **QC's times are on Tehran's clock**, the visit chart's axis included (`qc-time.ts`), unlike PM's, which are in the
  viewer's zone. A free range of «بازه زمانی» is in the viewer's zone, as on every page with that dialog.
  `/qc-inspection` says how long ago instead.
- **The API measures three different gaps; don't derive any from the rows on screen.** A record's interval
  (`intervalMinutes`, in the history) runs from the previous record of the same activity on the same equipment, over
  every record, so no filter changes it. The dashboard's gaps between visits run from the
  equipment's previous visit (`minutesSincePreviousVisit`) or the inspector's own, on any equipment
  (`minutesSinceInspectorsPreviousVisit`). Both are measured after filtering, and only within a run of consecutive
  shifts, so the filters do change them, and subtracting two rows would bridge shifts that are apart.
- **The dashboard opens by asking for no time at all, never for `previous-day` by name.** The server then picks «روز
  قبلی», and falls back to the last 24 hours where no shift program covers now. Asked by name, that is an empty page.
- **A long gap or no visit is never coloured as a warning.** QC has no schedule, so nothing is late.
- The QC folder shows the API's own `detail` for `equipment-retired`, since it names the equipment
  (`qc-equipment/server-errors.ts`). Everywhere else in QC the words are this app's.
- **Never put a folder tab's content in `matTabContent`**: see
  [pm-plans](../pm-plans/CLAUDE.md#the-equipments-folder-pm-plansequipmentid). `/qc-equipment` also shares its cards
  with `/pm-plans`, and their markup rules are there.
- The monitoring charts are built by hand, for the reasons in [pm-dashboard](../pm-dashboard/CLAUDE.md).
