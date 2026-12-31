# The daily dashboard: reviewing daily BOMs

For `core/bom-dashboard/` and this feature. Unmeasured lines and edit reasons are in [boms](../boms/CLAUDE.md), and
«بدون آنالیز استاندارد» in [manufacturing-instructions](../manufacturing-instructions/CLAUDE.md).

## Rules

- **A daily BOM is reviewed once.** Only an edit sends a reviewed one back to pending; nothing revokes a review. A 409
  `bom-already-reviewed` means someone else was first: say so, and re-read.
- **One vocabulary** (`core/i18n/approval-labels.ts`) for the report, the dashboard and the audit log. A missing reviewer
  or note is a plain hyphen «-», not the em dash of other missing values.
- **The management note keeps its line breaks** (`white-space: pre-line`). On an approved analysis it holds one line for
  each of the reviewer's own edits; on a rejected one it is the rejection's reason.
- **Every write re-reads both lists; nothing patches the card.** A review changes what the filters let through, and an
  edit moves the order and the status.
- **Focus survives that re-read.** The card gives it to its pencil or, after a review, its header. If the card is gone, it
  goes to the panel's heading, else the first product.
- **The inline weight edit sends the whole composition**, because the `PATCH` replaces it
  (`core/bom-dashboard/material-weight-edit.ts`). It asks for the reason first, in a dialog.
- **Differences use the standard's current weights, while the status is a decision made earlier.** The panel's note says
  so. The page shows no score, so nothing on it says «امتیاز».
- **A difference is unsigned, in a neutral pill** with its direction in words.

## Filters

- **They narrow the whole dashboard on the server**, so the same filters go out on both requests. A product they drop has
  its panel closed for good: it doesn't reopen when the product comes back.
- **«وضعیت تایید» opens on «در انتظار تایید».** That default lives in the page component alone, so that each visit resets
  it: never in a service, the URL or storage. `/boms` opens unfiltered.
- **A named reviewer lifts that default** (`withReviewers`), since a pending BOM has no reviewer and the two together
  match nothing. A status the visitor chose stays.
- **The reviewer filter needs its blank option** «بدون تایید/رد کننده» (`''`). Without it, ticking every reviewer reads as
  "no filter" and shows pending ones too. The report has it as well. A named reviewer matches what they approved and
  what they rejected alike.

## Markup that must not change

Browser tests outside this project find these by role, name, class and position.

- The two number searches are plain text inputs, «شماره سفارش» and «شماره ردیابی», in the group «جست‌وجوی شماره». Not
  `app-table-search`, which is a searchbox by default. The approval filters are in the group «فیلتر تایید».
- **«پاک کردن فیلترها» is on the page once**: beside the filters' summary, or in the empty state when there are no
  products. So the time filter's chip is an `inline` `app-active-filters`, without «پاک کردن همه».
- **«تایید» and «عدم تایید» are in the card's body**, because its header is itself a button. `aria-describedby` tells them
  apart by the order number. The rejection dialog's submit is «عدم تایید» too; the page behind it is hidden then.
- The pencils are «ویرایش وزن مواد اولیه {material} جز {component}» and «ویرایش توضیحات», and the edit details' list is
  «جزئیات ویرایش».
- These classes stay: `.analysis__order-number`, `.analysis__tracking-number`, `.analysis__operator`,
  `.analysis__approval-status`, `.analysis__reviewed-by`, `.analysis__description`, `.analysis__management-note` (on
  a rejection too), `.analysis__rejection` and `p.analysis__no-standard`.
