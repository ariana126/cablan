# Base data, products, MIs and daily BOMs

For the features in `specs/bom-registration/`, their steps, `screenplay/bom-registration/`, the page objects those use
in `screenplay/ui/`, and the context modules they set in `screenplay/common/`. The header comment of each module gives
its doors and its requests.

## Doors

- **UI** for the plain `When`s, **HTTP** for preconditions, facts and refusals of a role.
- **A «تلاش …» refused because the record is in use goes through the browser**, unlike in the other areas: the rule is
  told in the open dialog. The product tree and its classification send every «تلاش …» over HTTP, and so do the daily
  BOM's order rules.
- **A «تلاش …» about a form itself goes through the browser**: a product without a name, or a copy of a product or an MI.
- **A «تلاش …» on an MI goes by the role** (`mayWriteMis`): the browser for those who may write MIs, whose refusal is the
  form's, and HTTP for the rest.
- «… تلاش می کند محصول موقت «…» را ثبت کند» is one sentence with three doors, so the sentences after it go by
  `common/refusal-door-context.ts`.
- **HTTP where the form can't express it**: a line outside the MI, another MI for a standard BOM, two entries replacing
  one line, a component or material nobody registered.
- **Some passive `Given`s still use the browser**, because the state they make lives only on the page: the preview left
  open by a registration (`bom-preview.ts`), the change list of an import (`material-import.ts`), and what was chosen on
  `/products` (browsing-products).

## MIs, standard BOMs and daily BOMs

- **The MI owns the composition, the standard length and the MI code.** Older sentences still give a product a
  composition; it is remembered and used for that product's MI (`manufacturing-instruction-records.ts`).
- **«آنالیز استاندارد "X"» is the current one of MI X**, since an MI may have several.
- **«برای روش تولید X هیچ آنالیز استانداردی ثبت نشده باشد» is a declaration, not only a check.** Without
  `declareTheMiHasNoStandardBom` the next daily-BOM precondition would register a standard BOM, and the daily BOM would
  be pinned.
- **«جاری» is the newest, and the clock is frozen**, so a registration whose order matters lets a minute pass first.
- **An MI form lists the catalog as it was when the form opened.** Register its components and materials before that,
  and before accepting a product's offer.
- **A sample length nobody names is 100 cm**, so that sample weights equal per-metre weights and the older scenarios keep
  their numbers. A daily BOM without a length, or with a four-decimal weight, comes only through the test-only
  `testing/boms/legacy-daily-boms`.
- The background's standard BOM in registring-bom gets the lines the scenario names later: a `Before` hook reads every
  «مواد اولیه "X" جز "Y"» off the pickle. A sentence that words a line differently isn't found.

## Products and their classification

- **A product name no family makes is registered by hand in the default family «محصولات متفرقه»**, which is why older
  features state no classification. A fixture that counts audit entries defines that family first
  (`EnsureTheDefaultFamilyIsDefined`), or its entries land among those counted.
- **Never leave a value allowed whose branch has no list for the next attribute.** The backend then refuses to reorder
  the family (409 `product-family-structure-incomplete`).
- **Codes are the system's**: the smallest free one. A precondition that names a code changes it afterwards and never
  moves a sibling, so state the coded nodes first.
- **Fill a full folder with the bulk fixtures** (`FillTheFamilyFolderWithFolders`, `FillTheFolderWithProducts`):
  a login and a read for each one doesn't fit the 60 s step timeout.
- **An attempted change of the classification is sent already `confirmed`.** Unconfirmed, a missing rule would look like
  a refusal.
- The new product form shows no family select while there is no family, so a step that waits for it needs one defined.
- A code or a folder from before the automatic ones comes only through `testing/products/legacy-*`.

## What would pass for the wrong reason

- **Some "nothing changed" sentences compare with a note taken before the action**: those about MIs, the product tree and
  its classification, the source of a copy, a standard BOM named by its code («آنالیز استاندارد "X" ویرایش نشده باشد»), and a
  daily BOM named after an MI's correction. A new action before one of them takes the note too.
- **The older ones take any refusal as proof.** «محصول / جز / مواد اولیه / آنالیز … جدیدی ثبت نشده باشد» and «… ویرایش نشده
  باشد» about an unnamed record pass at once when the actor's last answer is above 399, even a 400 for a badly built
  request. So the attempt itself or a «پیغام خطای …» step has to pin which refusal it was. Only a product form that was
  opened and left compares the products with a note instead. «آن آنالیز روزانه ویرایش نشده باشد», with «آن», isn't one of
  them: it always reads the order number and MI code back.
- After a browser attempt those look at the system, but «آنالیز استاندارد ویرایش نشده باشد» then checks only that the standard
  BOM still exists.
- **A confirmed correction notes the audit log first**, because «رویداد ویرایش …» means the entry since then.
- **A check that nothing was offered waits first**: at once, it would pass before the offer came.
- After an attempt over HTTP, «هیچ محصول جدیدی ثبت نشده باشد» requires a refusal for a rule and rejects a
  `validation-error`: a badly built request registers nothing either.
- The same import error on one row and on several is two problems: `code-taken` and `duplicate-code-in-file`.

## The pages

- **Every browser registration of a product or an MI answers the offer that follows it** («خیر» unless the scenario is
  about the offer), or its overlay hides the page from the next step.
- **`/products` keeps its branch, search and filters in memory only.** A step that builds on them starts with
  `OpenTheProductsPageUnlessOpen`; a navigation loses them.
- **Find a folder by its path, not its name**: one name may stand in several branches.
- The list shows 25 products a page, so a check of the whole list also reads the page's own count.
- **Don't filter rows with `.where(…, isPresent())`**: each row that doesn't match costs about 250 ms. Read the column at
  once (`common/texts-at-once.ts`).
- **Detect a stacked confirmation by presence, never by visibility**: while it opens, it already covers the form and isn't
  visible itself. Name it in the locator, since an unnamed `dialog` then matches two and Playwright refuses that.
- **A duplicate confirms «only if asked»** (`ConfirmTheCorrectionIfAsked`), because nothing pins whether uniqueness or use
  is checked first. A standard BOM's correction never asks.
- In the daily-BOM form the order number goes in first: «کد MI» offers only that order's codes.
- A material may be in two components, so its weight field is found inside its component's `group`.

## Flags these steps set

Sentences shared with other features read them, so a new step of the same kind sets them too:
`refusal-door-context`, `mi-code-error-context`, `order-number-form-context`, `tracking-number-error-context`,
`product-baseline-context`, `material-statement-context` and `edit-target`, all in `screenplay/common/`.
