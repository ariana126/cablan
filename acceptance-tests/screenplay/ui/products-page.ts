import { Answerable } from '@serenity-js/core';
import { equals, isPresent } from '@serenity-js/assertions';
import { By, PageElement, PageElements, Value } from '@serenity-js/web';

/** The offer a product registration opens — issue #128's, which offers an MI since products lost
 * their composition (plan `2026-12-07-manufacturing-information.md`, Global Constraints). */
const ACCEPT_MI_OFFER = 'بله، تعریف روش تولید';
const DECLINE_MI_OFFER = 'خیر';

/** Issue #141's two choices of «نحوه نام‌گذاری». */
export type ProductNamingLabel = 'بر اساس مسیر' | 'دستی';

/**
 * Lean Page Object for `/products` (`frontend/src/app/features/products/...` — no such route
 * exists yet at the time this was written; neither does the backend's `products` module, which is
 * being built in parallel against the same dispatch this automation was written against). Locates
 * elements and reports what they say — nothing else; the behaviour that uses them lives in
 * `screenplay/bom-registration/{register,edit,delete}-product.ts` and `products-form.ts`.
 *
 * The locators of the page, the product form and the MI offer are confirmed against the frontend's
 * source. Those of component and material rows, marked ASSUMPTION, are not. All are made by
 * anchoring on accessible name (role + visible text) rather than structure — mirroring
 * `screenplay/ui/components-page.ts` and `screenplay/ui/materials-page.ts`, on the expectation that
 * `/products` follows the same Angular Material dialog-form convention. The one structural
 * departure from those two: a product's components and each component's materials are dynamic,
 * repeatable groups (an Angular `FormArray`, most likely), so this page also has to locate *rows*
 * of a form, not just fields.
 */
export const ProductsPage = {
  /** The page header's `<h1>`, confirmed against `products-page.ts`. */
  heading: () =>
    PageElement.located(
      By.role('heading', { name: 'مدیریت محصولات', level: 1, exact: true }),
    ).describedAs('page heading'),

  /**
   * The new product form's own heading, «افزودن محصول» (`app-dialog-head`'s `<h2 mat-dialog-title>`,
   * confirmed against `product-form-dialog.ts`'s create mode) — what tells it from the edit form
   * («ویرایش <name>»). Issue #133's «تعریف محصول مشابه» opens the same create form, pre-filled.
   */
  newProductFormHeading: () =>
    PageElement.located(
      By.role('heading', { name: 'افزودن محصول', exact: true }),
    ).describedAs('new product form heading'),

  /** The product form's «انصراف» (`mat-dialog-close`), scoped to the open dialog. */
  cancelButton: () =>
    PageElement.located(By.role('button', { name: 'انصراف', exact: true }))
      .of(PageElement.located(By.role('dialog')))
      .describedAs('cancel product form button'),

  /**
   * The toolbar's «محصول جدید» opens the new product form. The product goes to the root unless its
   * «پوشه» says otherwise. It replaced the list's «افزودن محصول» when `/products` became a tree
   * (product tree locator contract, confirmed against `products-page.ts` and a green suite run).
   */
  addButton: () =>
    PageElement.located(
      By.role('button', { name: 'محصول جدید', exact: true }),
    ).describedAs('new product button'),

  /**
   * The product's name field in whichever product form is open — register, edit or similar, which
   * share one form component. Since issue #141 its label follows the form's «نحوه نام‌گذاری»: in
   * path naming (the default) it is the optional closing phrase «عبارت تکمیلی», in manual naming
   * the required «نام کامل». It replaced the earlier «اسم محصول». Either label is accepted, so every
   * older registration, rename and similar product, none of which touches the naming, keeps
   * reaching it in whichever mode the form opened.
   * One plain text field, relabelled by the naming: confirmed against `product-form-dialog.ts` and
   * `product-naming.ts#nameFieldLabel`.
   */
  nameField: () =>
    PageElement.located(
      By.role('textbox', { name: /^(عبارت تکمیلی|نام کامل)$/ }),
    ).describedAs('product name field'),

  /** Issue #141, path naming's optional «عبارت تکمیلی». Confirmed, as `nameField`. */
  closingPhraseField: () =>
    PageElement.located(
      By.role('textbox', { name: 'عبارت تکمیلی', exact: true }),
    ).describedAs('product closing phrase field'),

  /** Issue #141, manual naming's required «نام کامل». Confirmed, as `nameField`. */
  manualNameField: () =>
    PageElement.located(
      By.role('textbox', { name: 'نام کامل', exact: true }),
    ).describedAs('product manual name field'),

  /**
   * Issue #141: one choice of the product form's «نحوه نام‌گذاری» (the word carries a ZWNJ), «بر
   * اساس مسیر» (the default) or «دستی». Confirmed against `product-form-dialog.ts`: a
   * `mat-radio-group` — `role="radiogroup"` named «نحوه نام‌گذاری» — in the open dialog, holding
   * two `mat-radio-button`s named by their labels.
   */
  namingOption: (label: ProductNamingLabel) =>
    PageElement.located(By.role('radio', { name: label, exact: true }))
      .of(
        PageElement.located(
          By.role('radiogroup', { name: 'نحوه نام‌گذاری', exact: true }),
        ).of(PageElement.located(By.role('dialog'))),
      )
      .describedAs(`«${label}» product naming`),

  /**
   * Product tree: the product's own code, «کد» (a `mat-label`), scoped to the open dialog. Only the
   * edit form has it, pre-filled: the system gives a new product its code (issue #148). Choosing
   * another folder hides it, and a «tmp-N» code may stand while only the name changes. Confirmed
   * against `product-form-dialog.ts`.
   */
  codeField: () =>
    PageElement.located(By.role('textbox', { name: 'کد', exact: true }))
      .of(PageElement.located(By.role('dialog')))
      .describedAs('product code field'),

  /**
   * Product tree: the folder the product is filed in, «پوشه». It is an `app-searchable-select`
   * offering «ریشه», then each folder by its full name (`folder-options.ts`). «تعریف محصول مشابه»
   * pre-selects the source's folder. Confirmed against `product-form-dialog.ts`.
   */
  folderField: () =>
    PageElement.located(By.role('combobox', { name: 'پوشه', exact: true }))
      .of(PageElement.located(By.role('dialog')))
      .describedAs('product folder field'),

  /** Shared by the create and edit forms. Confirmed against `product-form-dialog.ts`. */
  submitButton: () =>
    PageElement.located(
      By.role('button', { name: 'ثبت محصول', exact: true }),
    ).describedAs('submit button'),

  /**
   * Confirmed against `product-form-dialog.ts` (its `app-error-banner`, `role="alert"`). Unlike
   * `ComponentsPage.dialogError()`/`MaterialsPage.dialogError()` — a field-level
   * `<mat-error>` next to a name input — this feature's own two rules ("هر محصول حداقل یک جز دارد",
   * "هر جز حداقل یک مواد اولیه دارد") aren't about any *one* field, so this anchors on one
   * root-level `role="alert"` banner instead, mirroring `LoginPage.errorMessage()`. This feature
   * never tests a product-name validation rule, so there's no field-level error to disambiguate
   * from. The corresponding `Ensure*` tasks (`products-form.ts`) only assert this is visible, not
   * what it says.
   */
  formError: () =>
    PageElement.located(By.role('alert')).describedAs(
      'product form error message',
    ),

  /** A field's `mat-error` in the open dialog — what refuses a form whose only fault is a field
   * (an empty name), now that a product has no composition to raise the form's alert. */
  fieldErrors: () =>
    PageElements.located(By.css('mat-error'))
      .of(PageElement.located(By.role('dialog')))
      .describedAs('product form field errors'),

  /** ASSUMPTION: appends a new, empty component row to the open product form. */
  addComponentButton: () =>
    PageElement.located(
      By.role('button', { name: 'افزودن جز', exact: true }),
    ).describedAs('add component button'),

  /**
   * ASSUMPTION: every component is rendered as its own accessible group (e.g.
   * `<fieldset role="group" aria-label="جز">`), repeated once per component via `*ngFor` — sharing
   * the SAME accessible name on every row, rather than a numbered one, so this collection is
   * addressed *positionally* (`.first()`, `.last()`) instead of the test having to assume a
   * numbering scheme the real markup might not carry. That positional addressing is safe here
   * because every task that reads from this collection either just appended the row it wants
   * (`.last()`, right after clicking `addComponentButton()`) or knows, from how the scenario's own
   * test data was set up, that there is exactly one pre-existing row (`.first()`).
   */
  componentRows: () =>
    PageElements.located(
      By.role('group', { name: 'جز', exact: true }),
    ).describedAs('component rows'),

  /**
   * The labelled picker for a specific component row — scoped with `.of(row)` since every row
   * shares this same label. Confirmed live against the real markup: a component/material can no
   * longer be typed freely (see `frontend/src/app/features/products/product-form-dialog.ts`'s own
   * class-level comment — registering or editing a product never mints a new `Component`/`Material`
   * master row, so the backend now rejects a name that doesn't already resolve to one), so this is a
   * searchable autocomplete (`app-searchable-select`), a label-associated text input whose
   * accessible role is `combobox`, not `textbox`. It is driven by typing then clicking an option
   * (`common/searchable-select.ts`). The input lives inside this row's DOM (unlike the options it
   * opens — see `openComboBoxOptions()` below), so scoping `.of(row)` still finds it.
   */
  componentNameField: (row: Answerable<PageElement>) =>
    PageElement.located(By.role('combobox', { name: 'اسم جز', exact: true }))
      .of(row)
      .describedAs('component name field'),

  /**
   * ASSUMPTION: removes the component row it's scoped to *from the form* — not a real, persisted
   * delete of a master `components` row (see `delete-component.ts#DeleteComponent` for that).
   */
  removeComponentButton: (row: Answerable<PageElement>) =>
    PageElement.located(By.role('button', { name: 'حذف جز', exact: true }))
      .of(row)
      .describedAs('remove component row button'),

  /** ASSUMPTION: appends a new, empty material row to the component row it's scoped to. */
  addMaterialButton: (componentRow: Answerable<PageElement>) =>
    PageElement.located(
      By.role('button', { name: 'افزودن مواد اولیه', exact: true }),
    )
      .of(componentRow)
      .describedAs('add material button'),

  /** ASSUMPTION: mirrors `componentRows()` one level down — every material row within a given
   * component shares the same accessible group name, addressed positionally the same way. */
  materialRows: (componentRow: Answerable<PageElement>) =>
    PageElements.located(By.role('group', { name: 'مواد اولیه', exact: true }))
      .of(componentRow)
      .describedAs('material rows'),

  /**
   * The component row of the open form whose picker holds `name` — for an edit that targets one
   * existing component by name (issue #94's composition-lock examples) rather than by position.
   * ASSUMPTION: the picker of an already-composed row shows the chosen component's name as its
   * input value.
   */
  componentRowNamed: (name: string) =>
    PageElements.located(By.role('group', { name: 'جز', exact: true }))
      .where(
        Value.of(
          PageElement.located(
            By.role('combobox', { name: 'اسم جز', exact: true }),
          ),
        ),
        equals(name),
      )
      .first()
      .describedAs(`component row "${name}"`),

  /** The same, one level down: the material row of `componentRow` whose picker holds `name`. */
  materialRowNamed: (componentRow: Answerable<PageElement>, name: string) =>
    PageElements.located(By.role('group', { name: 'مواد اولیه', exact: true }))
      .of(componentRow)
      .where(
        Value.of(
          PageElement.located(
            By.role('combobox', { name: 'اسم مواد اولیه', exact: true }),
          ),
        ),
        equals(name),
      )
      .first()
      .describedAs(`material row "${name}"`),

  /**
   * Issue #122. ASSUMPTION (frontend built in parallel): each component row of the register and
   * edit dialogs carries «انتقال <component name> به بالا» / «… به پایین» buttons, the first row's
   * «بالا» and the last row's «پایین» disabled. Named by the component, so unique in the open dialog
   * and located unscoped.
   */
  moveComponentUpButton: (componentName: string) =>
    PageElement.located(
      By.role('button', {
        name: `انتقال ${componentName} به بالا`,
        exact: true,
      }),
    ).describedAs(`move "${componentName}" up button`),

  /** The «به پایین» twin of `moveComponentUpButton`. ASSUMPTION, likewise. */
  moveComponentDownButton: (componentName: string) =>
    PageElement.located(
      By.role('button', {
        name: `انتقال ${componentName} به پایین`,
        exact: true,
      }),
    ).describedAs(`move "${componentName}" down button`),

  /** Same idea as `componentNameField()` one level down — a searchable `combobox`, not a
   * `textbox`. */
  materialNameField: (materialRow: Answerable<PageElement>) =>
    PageElement.located(
      By.role('combobox', { name: 'اسم مواد اولیه', exact: true }),
    )
      .of(materialRow)
      .describedAs('material name field'),

  /**
   * The options rendered by WHICHEVER `mat-select` overlay is currently open — deliberately NOT
   * scoped `.of(row)`, unlike `componentNameField()`/`materialNameField()` above: Angular CDK's
   * overlay container is appended as a sibling of the app root at the end of `<body>`, not nested
   * inside the row that opened it, so a row-scoped locator would never find these. Safe to read
   * unscoped because this suite only ever has one combobox open at a time — the same assumption
   * `screenplay/bom-registration/{bom,standard-bom}-form.ts#SelectOption` already makes when it
   * clicks a freshly-opened option by its global, unscoped locator.
   */
  openComboBoxOptions: () =>
    PageElements.located(By.role('option')).describedAs(
      'options of the open combobox',
    ),

  /** ASSUMPTION: removes the material row it's scoped to *from the form* — not a real, persisted
   * delete of a master `materials` row. */
  removeMaterialButton: (materialRow: Answerable<PageElement>) =>
    PageElement.located(
      By.role('button', { name: 'حذف مواد اولیه', exact: true }),
    )
      .of(materialRow)
      .describedAs('remove material row button'),

  /**
   * A product as `/products` shows it: since the product tree, a node of the tree named by the
   * product's own name (`product-tree-page.ts`; confirmed). Edit,
   * delete and «تعریف محصول مشابه» are items of the node's menu (`products-form.ts
   * #ChooseTreeNodeAction`); the list's direct «ویرایش <name>» button went with the list.
   */
  productNamed: (name: string) =>
    PageElement.located(By.role('treeitem', { name, exact: true })).describedAs(
      `product named "${name}"`,
    ),

  /**
   * The delete confirmation dialog's one filled button, «حذف محصول», named for what it deletes and
   * not with the product's own name, since only one such dialog can be open at a time.
   */
  confirmDeleteButton: () =>
    PageElement.located(
      By.role('button', { name: 'حذف محصول', exact: true }),
    ).describedAs('confirm delete button'),

  /**
   * The dialog a successful registration opens, offering to define the new product's MI — found as
   * the open `role="dialog"` holding the offer's «بله» button, so the question it asks is read off
   * it rather than assumed into the locator. Confirmed against `mi-offers.ts`: a Material
   * dialog whose text carries «محصول با موفقیت ثبت شد. آیا می‌خواهید برای این محصول روش تولید
   * تعریف کنید؟».
   */
  miOffer: () =>
    PageElements.located(By.role('dialog'))
      .where(
        PageElement.located(
          By.role('button', { name: ACCEPT_MI_OFFER, exact: true }),
        ),
        isPresent(),
      )
      .first()
      .describedAs('MI offer'),

  /** The offer's `<button>` «بله، تعریف روش تولید», as `miOffer`. Unique on the page. */
  acceptMiOfferButton: () =>
    PageElement.located(
      By.role('button', { name: ACCEPT_MI_OFFER, exact: true }),
    ).describedAs('accept MI offer button'),

  /** The offer's «خیر» — scoped to the offer, since «خیر» is a word another dialog could
   * use. */
  declineMiOfferButton: () =>
    PageElement.located(
      By.role('button', { name: DECLINE_MI_OFFER, exact: true }),
    )
      .of(ProductsPage.miOffer())
      .describedAs('decline MI offer button'),
};
