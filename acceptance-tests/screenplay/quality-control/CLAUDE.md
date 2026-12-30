# Production QC

For the features in `specs/quality-control/`, their steps, this folder and `screenplay/ui/qc-*`. The header comment of
each module says its doors and its contract. Equipment, its deletion and its correction belong to
[maintenance-management](../maintenance-management/CLAUDE.md), and so do several shared steps, its «… در سیستم ثبت شده
باشند» among them. registring-equipment's two QC rules use the steps here.

## Doors

- **API for nearly everything**, «… مشاهده می کند» of the records, the folder and the monitoring dashboard included:
  what counts, what a filter selects and how an interval is measured are backend rules.
- **UI only where the sentence is about the screen**: an empty title in the define dialog, the inspection list and
  its panels, the folder's tabs, the scan, recording several activities together and what the recording
  dialog offers or refuses, the button within reach.
- **«… QR تجهیز … را اسکن می کند» uses the page's camera, but «… QR چاپ شده قبلی را اسکن می کند» is an API read** of
  the id in the payload. The PDF is neither downloaded nor decoded, so no scenario proves what it holds.
- **Recording one activity goes through the API although the product records only after a scan.** The rule that a scan
  is needed has scenarios of its own.

## Sessions and records

- **Act through `performAsTheActor`, which logs the persona in afresh, and renew no session in a QC precondition.** Records
  «در … ساعت …» move the clock past older sessions. And an actor's credentials note once outlived its scenario, so
  renewing logged in a persona the truncate had removed: a 401.
- Records without a minute are made a minute apart, so «آخرین» is never a tie on the frozen clock.
- A record implies its assignment, so `recordedAsAPrecondition` assigns first. A scenario about a missing assignment
  unassigns afterwards.
- **A precondition that submits several activities checks every outcome, and a resend checks its own answer** against
  the first one. Otherwise a failed first sending lets the resend make the records, and the counts still pass.
- The dashboard's `from` starts its minute and its `to` ends it (`…:59.999`), as the page sends them. Without that, a
  record at 23:59:30 falls outside «… تا "… 23:59"».

## Sentences

- **«فعالیت QC … به تجهیز … تخصیص داده شده باشد» checks after «انتظار می رود» and arranges elsewhere.** A `BeforeStep`
  hook in this area's `common.steps.ts` reads the keyword.
- «پیغام خطای شماره ردیابی …» is registring-bom's too (`common/tracking-number-error-context.ts`), and «… همان ثبت را
  دوباره می فرستد» is PM's too (`common/last-submission.ts`). A step that starts either sets the flag.
- **A «تلاش …» that «به او گفته شود که … استفاده شده است» may follow calls `triedThrough('api')`**
  (`common/refusal-door-context.ts`), as the two here do. No hook resets it. The QC sentences read the 409 directly, but
  the shared ones go by this flag, and would read whatever an earlier scenario left.
- The facts about intervals and counts read the records with the filters of the last «… مشاهده می کند»
  (`common/qc-history-view-context.ts`).

## The inspection page

- **Its panels are closed at first, and a closed one draws nothing.** Open it (`OpenQcEquipment`) before checking that
  something is *not* offered, or the check proves nothing. Never click a header without looking: that may close it.
- **The recording dialog and the submission dialog over it have the same name.** The first of that name is the
  recording one, and the last dialog open is the submission one, with «شماره ردیابی».
- A scan has 15 seconds, because the decoder loads only when the camera opens. The dialog closes only for a code that
  can be recorded, so an unread code fails there.
- Its times are relative and in Persian digits, and come from the browser's clock, which only the login sets.
- With the scan dialog open the page's heading can't be found by role, so «… با دوربین اسکن باز …» checks the address
  and the dialog.
- «در دید» is stricter than `isVisible()`: the whole button is in the viewport and nothing covers its centre
  (`common/phone-screen.ts`).
