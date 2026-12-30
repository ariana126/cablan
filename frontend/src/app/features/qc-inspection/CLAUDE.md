# «بازرسی حین تولید» (`/qc-inspection`)

**Read [qc-executions/CLAUDE.md](../qc-executions/CLAUDE.md) first**: the shared QC rules, and how a scan records.
Design: `docs/superpowers/specs/2026-12-21-collapse-qc-inspection-by-equipment-design.md`.

- **The ids of the open equipment live in the page**, so a refresh or a failed read doesn't close them.
- "How long ago" moves on its own: the page's `now` ticks, and nothing else should read the clock.

Browser tests outside this project find these by class, role and position:

- one `mat-expansion-panel` per equipment, with `.qc-equipment__title` (exactly the name) and
  `.qc-equipment__last-visit` in its header;
- in it a table of exactly «فعالیت» and «آخرین انجام», with no checkbox;
- one «اسکن QR تجهیز» on the page, and no progress bar but the data sheet's, which means loading;
- in the recording dialog, per activity a toggle group named exactly by it, with «بررسی نشد» (checked at first), «مشکلی
  نبود» and «ایراد داشت», and under the last a textbox «توضیحات {activity}». The dialog has no other textbox.
