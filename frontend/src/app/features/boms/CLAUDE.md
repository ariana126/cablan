# Daily BOMs: the list and the form

For `core/boms/` and this feature. Their review is in [bom-dashboard](../bom-dashboard/CLAUDE.md), orders in
[orders](../orders/CLAUDE.md), and what a missing standard BOM means in
[manufacturing-instructions](../manufacturing-instructions/CLAUDE.md).

Designs in `docs/superpowers/specs/`: `2026-12-01-sample-length-design.md`,
`2026-12-07-manufacturing-information-design.md`.

## Rules

- **The composition is cloned from the MI, and the form collects weights only.** Choosing another code in an edit clones
  it again, keeping the weights of the pairs both share.
- **Registering is not approving.** The preview says that the analysis is saved and waits for review. Nothing in it is
  named «تایید», and it has one «بستن» only, so the head has no close button.
- **The description is always sent**, so that it can be cleared.
- **`resamplable` is the API's**: never derive it from the status.
- **The reason for an edit is required by the server, never by the form.** A save that changes nothing goes through
  without one, and only the API knows. Its `edit-reason-required` shows on «دلیل ویرایش», with the dialog open.
- **`editSource` decides where a correction lands**: `'dailyBoms'` (this page, the preview included) in the edit details,
  `'dashboard'` in the management note once the analysis is approved.
- **An edit record's `heading` is the API's text, in Tehran's time**: show it as is, and never format a date for it.
- **«جزئیات ویرایش» is for every role**; it only reads. «مشاهده در داشبورد روزانه» shows only to a role that reaches it.
- **`?register=true` is handled once**, after the MIs load, and is then dropped from the URL. A reload doesn't open the
  form again.

## Unmeasured lines

A correction of an MI in use adds its new lines to every daily BOM **unmeasured**.

- **`null` is "not measured", never zero** (`measuredOrNull`). It reads «ثبت نشده» everywhere a weight shows, and has no
  difference pill.
- The form opens such a weight empty and requires it. The dashboard's inline edit saves one line, and sends the **other**
  unmeasured ones back as `null`.

## The sample length

- **While registering and re-sampling the weights are the sample's; an edit's are per metre.** The API stores the weight
  of one metre.
- **`core/boms/sample-length.ts` repeats the API's rule, on exact decimals.** Binary floats give 0.12 where the API stores
  0.13. Change both.
- **Changing a stored length rescales from the weights the form opened with**, not from those on screen, so typing 20 and
  then 30 gives the same as typing 30.
- **An edit sends `sampleLength` only when it changed**, with the final weights beside it. The API rescales when it gets
  no weights, so nothing is rescaled twice.
- A daily BOM from before sample lengths has `null`; the field is then optional.
- `NaN` is an empty number field in the model.

## Traps in the form

- **The layout is load-bearing.** Browser tests outside this project take a field as visible only if the point at its
  centre is the field itself, and the accessibility suite pins that at 1280×720.
  - «شماره سفارش» has a row of its own. At half width its resting label covers the empty input's centre.
  - «کد MI» shares a row with «شماره ردیابی», and «طول نمونه» with «نام محصول». One field to a row makes a one-material
    registration scroll, and the order number leaves the view.
  - «طول نمونه» always floats its label, which is too long to rest at half width.
- **A `mat-select` with no options never opens**, so a click before the order's lookup answers would be lost. «کد MI» is
  disabled until it has some, and its hint says why.
- **A disabled field isn't validated.** An empty code is then refused at the form's root (`ORDER_FIRST`), and root errors
  show only after a submit.
- **The order's lookup is a `toSignal` pipeline, not `rxResource`**, whose pending task would hold `whenStable()` until a
  spec flushes it.
- **A `mat-select`'s label has no `for`**: a spec finds the field by its `mat-label` text.

## Markup that must not change

Browser tests outside this project find these by role, name and position.

- **The list's columns are pinned to nine business ones: don't add one.** A new fact goes in «جزئیات», as the sample
  length did.
- **The table fits a 1280px sheet with the drawer open.** Between 58rem and 64rem of sheet width the cells narrow to
  `--cablan-space-1`, on purpose, below the usual `--cablan-space-2`. The export's hint shares the header's row and must
  not add to its height.
- **A product code wraps only after a «/»**, by `<wbr>`, so that the cell's text stays the code.
- **The date cell needs its `&ngsp;`**, or its text joins the date to the time.
- A row's «جزئیات <order>» and «عملیات بیشتر برای <order>» are named by the order. «نمونه گیری مجدد» is told apart by
  `aria-describedby` instead, and «جزئیات ویرایش» is an item of the menu.
- **The form's MI select is labelled «کد MI», exactly**, though its options show the product too: the exception to
  "Naming the MI".
- «طول نمونه (سانتی‌متر)» has a ZWNJ and is a number input. Each component is a group «جز <name>», and each weight's label
  is «وزن «<material>» (گرم)».
