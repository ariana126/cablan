# One name for «روش تولید (MI)» across the app — design

Task: `unify-mi-naming`. Plan: [2026-12-20-unify-mi-naming plan](../plans/2026-12-20-unify-mi-naming.md).

## Intent and why

An MI (`ManufacturingInstruction`, ADR 0011, «روش تولید») appears in the UI under three names:

- «روش تولید»: the menu, its page, a product's tab, the products filter, the standard BOM form and
  the audit log;
- «کد MI» / «کدهای MI»: in «سفارشات» even where the *thing* is meant, for example «کدهای MI», «افزودن
  کد MI» and «تعداد کد MI», although an order is assigned MIs and each row shows the code with its
  product;
- «دستور ساخت»: the MI page's description.

The stakeholder wants one name, so a user meets one concept with one word.

## What was agreed (the stakeholder's card, restated)

**The naming rule:**

- The thing is «روش تولید (MI)», plural «روش‌های تولید (MI)».
- Its number is «کد MI».
- The add button is «افزودن روش تولید (MI)» everywhere.
- «(MI)» appears in the side menu, page and dialog titles, tab names, buttons, form field labels,
  column headers and filters.
- In message and description sentences only «روش تولید» appears, without «(MI)».
- «دستور ساخت» is removed.
- Wherever only the number is shown or chosen, «کد MI» stays. Examples: the «کد MI» column on the
  standard BOMs list, and the «کد MI» field of the daily BOM form.
- The texts that the two orders-on-phone tasks bring follow the same rule.
- No business rule changes.

**The agreed examples:**

- Side menu: «روش تولید (MI)».
- MI page:
  - heading «مدیریت روش‌های تولید (MI)»;
  - «روش تولید جدید» → «افزودن روش تولید (MI)»;
  - dialogs «ثبت روش تولید (MI) جدید», «ویرایش روش تولید (MI) …», «حذف روش تولید (MI)» and
    «تعریف روش تولید (MI) مشابه»;
  - description «برای هر گونه از محصول: کد MI، متراژ استاندارد و اجزا و مواد اولیه».
- Product profile:
  - tab «روش‌های تولید (MI)»;
  - «تعریف روش تولید» → «افزودن روش تولید (MI)»;
  - the offer after a product is registered: «بله، افزودن روش تولید (MI)».
- Products page: filter «روش تولید (MI)».
- Orders:
  - column «تعداد کد MI» → «تعداد روش تولید (MI)»;
  - in the details dialog and the order form, «کدهای MI» → «روش‌های تولید (MI)», each row still
    the code and its product;
  - «افزودن کد MI» → «افزودن روش تولید (MI)»;
  - description «هر سفارش و روش‌های تولید تخصیص‌یافته به آن».
- Standard BOM form: field «روش تولید (MI)».
- Audit log: the record type and the field name «روش تولید (MI)».

How the stakeholder will check it:

- Open the menu, the MI page, a product's MI tab, the products filter, «سفارشات» with an order's
  details, and the standard BOM form. Everywhere it says «روش تولید (MI)», and the add buttons
  read «افزودن روش تولید (MI)».
- «دستور ساخت» appears nowhere.
- An error message, such as registering an MI without a code, says only «روش تولید» or «کد MI»,
  with no added «(MI)».
- The «کد MI» column on the standard BOMs list is unchanged.

## Goals, non-goals, anti-goals

- **Goals:**
  - every **visible** label of the thing follows the rule, across the frontend;
  - the Gherkin lines that quote a renamed visible label follow it too, as do the acceptance
    suite's locators.
- **Non-goals:**
  - identifiers in code (`ManufacturingInstruction`, `miCode`, routes such as
    `/manufacturing-instructions`);
  - API contracts and backend messages;
  - spreadsheet export headers (they are all «کد MI», a number: unchanged);
  - the English expansion of "MI", which is shown nowhere;
  - Gherkin step wording that is business language rather than a quoted UI label (for example
    «روش تولید "MI-100" را … ثبت می کند», «با کد MI "1001"»).
- **Anti-goals:**
  - «(MI)» inside sentences;
  - renaming a number-only label away from «کد MI»;
  - changing any behaviour.

## Constraints

- The acceptance suite locates by role and accessible name (root `CLAUDE.md`, "The markup
  contract"). Every renamed button, heading, tab, combobox and menu entry has a locator in
  `acceptance-tests/screenplay/` that must change in the same change. Known ones:
  - `ui/manufacturing-instructions-page.ts`: «مدیریت روش‌های تولید», «روش تولید جدید», «ثبت روش
    تولید جدید», «ثبت روش تولید», «حذف روش تولید»;
  - `ui/product-profile-page.ts`: «روش‌های تولید», «تعریف روش تولید»;
  - `ui/products-page.ts`: «بله، تعریف روش تولید»;
  - `ui/orders-page.ts`: «افزودن کد MI», «کدهای MI»;
  - `planning/orders-form.ts`: «افزودن کد MI»;
  - `ui/standard-boms-page.ts`: «روش تولید» combobox, «روش تولید:» text;
  - `common/row-actions.ts`: «تعریف روش تولید مشابه»;
  - `home/main-menu-access.ts`: menu trail key «روش تولید»;
  - `audit-logging/mi-audit.ts`: record-type label «روش تولید»;
  - `bom-registration/product-profile.ts`: tab «روش‌های تولید».
- Two Gherkin lines quote a visible label and so must change with it:
  - `specs/bom-registration/registring-mi.feature`: «انتظار می رود "روش تولید" در آن منو درست بالای
    "محصولات" باشد» → `"روش تولید (MI)"`;
  - `specs/audit-logging/viewing-audit-log.feature`: the rule «… با نوع رکورد «روش تولید» …» and
    its step «… با نوع رکورد "روش تولید" …» → «روش تولید (MI)».

  The feature description of `registring-mi.feature` also says «دستور ساخت». It is reworded so the
  living documentation drops that name too.
- `make lint-accessibility` enforces accessible names, and frontend unit specs assert many of these
  strings. Both must change with the copy.
- Two Backlog tasks touch orders copy: `order-details-dialog-on-phone` (layout only) and
  `orders-list-on-phone` (description split into `description` + `descriptionDetail`, the phone
  hint, the pinned «تعریف سفارش»). Whichever lands second applies this rule to the other's strings.

## Approaches considered

1. **Change the copy in place, by a written rule plus a sweep (chosen).** Edit each label where it
   lives, guided by a classification table (thing-label / sentence / number-only) and a grep sweep.
   Update unit specs, a11y specs, acceptance locators and the two Gherkin lines in the same change.
   This is small, readable and follows how the app already holds its copy, inline in templates and
   `server-errors.ts` files.
2. **Introduce shared constants** (for example `MI_LABEL = 'روش تولید (MI)'`,
   `MI_LABEL_PLURAL`) in `core/i18n`, and use them everywhere. This makes the next rename one edit,
   but the app has no copy-constants layer, and Persian phrases built around it («ویرایش ${MI_LABEL}
   …», «تعداد …») read worse in templates than whole phrases. It also can't serve the acceptance
   suite, which must not import frontend code. Rejected for now. Whole phrases, grepable, are the
   house style.
3. **An i18n framework** (Angular `$localize` with a Persian catalog). This is far beyond a rename,
   and the app is Persian-only by design. Rejected.

## Design

### Classification (the rule as the builder applies it)

| Kind of text | Rule | Examples |
|---|---|---|
| Visible label of the thing: menu entry, page or tab title, dialog heading, sheet heading, button, menu item, field label, column header, filter label, audit record type or field name, browser tab title | «روش تولید (MI)» / «روش‌های تولید (MI)» | «مدیریت روش‌های تولید (MI)», «فهرست روش‌های تولید (MI)», «ثبت روش تولید (MI)» (the MI form's submit), «روش تولید (MI): 1001 — …» (the standard BOM form's locked line) |
| Add action | «افزودن روش تولید (MI)» | replaces «روش تولید جدید», «تعریف روش تولید», «افزودن کد MI», «بله، تعریف روش تولید» |
| Sentence: message, description, empty state, hint, error, confirmation body, offer question | «روش تولید» without «(MI)» | «این روش تولید دیگر وجود ندارد…» unchanged |
| Sentence whose subject was a renamed list or field of the thing | reworded to «روش تولید», no «(MI)» | «دست کم یک کد MI انتخاب کنید.» → «دست کم یک روش تولید انتخاب کنید.» |
| Number only: a column, field or message about the code itself | «کد MI» unchanged | standard BOMs' «کد MI» column, the daily BOM form's «کد MI», «این کد MI قبلاً برای روش تولید دیگری ثبت شده است.», «جستجوی کد MI یا محصول» |
| Accessible name only (not visible), for example `aria-label="'عملیات روش تولید ' + code"` | unchanged | the product MI tab's row menu and table names |
| Filter options | unchanged | «دارای روش تولید», «فاقد روش تولید» |

### Known strings, by place (the sweep must also find any others)

- `core/identity/navigation.ts`: menu entry «روش تولید» → «روش تولید (MI)».
- `app.routes.ts`: title «روش تولید · کابلان» → «روش تولید (MI) · کابلان».
- `features/manufacturing-instructions/`:
  - page heading → «مدیریت روش‌های تولید (MI)»;
  - description → «برای هر گونه از محصول: کد MI، متراژ استاندارد و اجزا و مواد اولیه»;
  - sheet heading → «فهرست روش‌های تولید (MI)»;
  - «روش تولید جدید» → «افزودن روش تولید (MI)»;
  - row menu «تعریف روش تولید مشابه» → «تعریف روش تولید (MI) مشابه»;
  - form titles → «ثبت روش تولید (MI) جدید», «ویرایش روش تولید (MI) <code>», and the similar
    form's title «تعریف روش تولید (MI) مشابه»;
  - form submit «ثبت روش تولید» → «ثبت روش تولید (MI)»;
  - delete confirmation head → «حذف روش تولید (MI)»;
  - `mi-offers.ts`: accept label «بله، تعریف روش تولید» → «بله، افزودن روش تولید (MI)». Its
    question sentences stay.
- `features/products/`:
  - tab «روش‌های تولید» → «روش‌های تولید (MI)»;
  - «تعریف روش تولید» → «افزودن روش تولید (MI)»;
  - `core/products/product-list.ts` filter label → «روش تولید (MI)»;
  - the sentence in `products-page.ts` that quotes the filter («… فیلتر «روش تولید» …») quotes its
    new name «روش تولید (MI)». A quoted label is the label.
- `features/standard-boms/standard-bom-form-dialog.ts`:
  - field «روش تولید» → «روش تولید (MI)»;
  - locked line «روش تولید: <code> — <product>» → «روش تولید (MI): <code> — <product>».
- `features/orders/`:
  - column «تعداد کد MI» → «تعداد روش تولید (MI)»;
  - details subtitle «کدهای MI» → «روش‌های تولید (MI)»;
  - details button and add dialog heading «افزودن کد MI» → «افزودن روش تولید (MI)»;
  - order form field «کدهای MI» → «روش‌های تولید (MI)»;
  - add dialog field «کد MI» → «روش تولید (MI)». Its options are code + product, like the form's;
  - add dialog note «همهٔ کدهای MI به این سفارش تخصیص داده شده‌اند.» → «همهٔ روش‌های تولید به این
    سفارش تخصیص داده شده‌اند.»;
  - in-use reason «… افزودن کد MI همچنان ممکن است.» → «… افزودن روش تولید همچنان ممکن است.»;
  - `server-errors.ts`: `MI_CODES_REQUIRED` → «دست کم یک روش تولید انتخاب کنید.»;
    `MI_CODE_REQUIRED` → «روش تولید را انتخاب کنید.»; `MI_CODE_NOT_OFFERED` → «روش تولید را از
    فهرست انتخاب کنید.». The messages about a specific code («این کد MI قبلاً …», «یکی از کدهای MI
    انتخاب‌شده …», «هر کد MI فقط یک بار …») stay. They speak of the number;
  - page description: the part before «؛» becomes «هر سفارش و روش‌های تولید تخصیص‌یافته به آن».
    The part after it («آنالیز روزانه فقط با همین کدها ثبت می‌شود») is a sentence and stays.
- `features/audit-log/`:
  - `record-type-labels.ts` «روش تولید» → «روش تولید (MI)»;
  - `field-labels.ts` «روش تولید» → «روش تولید (MI)», and the order field «کدهای MI» →
    «روش‌های تولید (MI)»;
  - «کد MI» and «کد MI آنالیز استاندارد» stay (numbers).
- Daily BOM (`features/boms/`): the «کد MI» field and its messages stay (number-only, as agreed).

## Technical decisions

- **Copy edited in place, with no constants layer.** This follows house style, and whole phrases
  stay grepable for the acceptance suite's locators.
- **Accessible-only names unchanged.** The rule is about what people see. Changing hidden names
  would churn locators for no visible gain.
- **A sentence quoting a renamed label quotes its new text.** Otherwise the sentence would point at
  a label that no longer exists.
- **The add dialog's single field becomes «روش تولید (MI)».** It offers code + product, the same
  as the order form's field that the stakeholder explicitly renamed. The daily BOM form's «کد MI»
  stays, as agreed.
- **Two Gherkin lines and one feature description change.** They quote visible text (a menu entry,
  an audit record type) or carry the removed name. Business step wording, «روش تولید "…"» and «کد
  MI "…"», already follows the rule and stays.
- **Docs follow the code.** Update the strings quoted in `frontend/CLAUDE.md`'s MI, products,
  orders, standard BOM and audit-log sections, and `acceptance-tests/CLAUDE.md` where it quotes
  them. Add a short "Naming the MI" note to `frontend/CLAUDE.md`, under "Persian, RTL", holding
  the classification table, so later features follow it.
- **Acceptance scope.** Changed areas include planning, bom-registration, audit-logging and home.
  Run `make acceptance-scope`, likely `all`. Choose a full run.

## Decided by the technical person

None.

## Left to the builder

- Any visible string the sweep finds that the lists above miss: classify it by the table. If it fits
  no row, leave it and list it in the report.
- The exact Persian of the reworded `registring-mi.feature` description, keeping its meaning without
  «دستور ساخت». For example: «روش تولید (MI) برای هر گونه از محصول مشخص می کند: محصولی که به آن
  تعلق دارد، کد MI یکتا، متراژ استاندارد و اجزا و مواد اولیه آن.»
