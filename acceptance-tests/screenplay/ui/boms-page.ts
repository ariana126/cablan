import { equals } from '@serenity-js/assertions';
import { By, PageElement, PageElements, Text } from '@serenity-js/web';
import { errorOfFieldLabelled, xpathLiteral } from './form-field';

/**
 * ASSUMPTION (issue #143, frontend built in parallel): the registration, re-sample and edit forms'
 * «طول نمونه (سانتی‌متر)» — a `type="number"` input (ARIA `spinbutton`) whose `<mat-label>` is
 * this text. The label carries a ZWNJ (U+200C) in «سانتی‌متر», written as an escape so an editor
 * cannot silently lose it.
 */
const SAMPLE_LENGTH_LABEL = 'طول نمونه (سانتی\u200cمتر)';

/** The accessible name of a material's weight field, which issue #143 kept as it was: in the
 * registration and re-sample forms it holds the sample weight, in the edit form the per-metre one. */
const weightFieldName = (materialName: string): string =>
  `وزن «${materialName}» (گرم)`;

/**
 * ASSUMPTION (issue #143): each component's lines in the daily-BOM form are wrapped in a
 * `role="group"` named by the component, so a material present in two components (registring-bom's
 * «پی وی سی» in «عایق» and «روکش») is reached within its component's group. The frontend's
 * `<fieldset role="group">` is named «جز <component>» by its `aria-label` and shows the bare name
 * in its `<legend>`; the group is accepted named either way. XPath over the `role` attribute,
 * not `By.role`, since a role-name match is whole-string: **structural, not protected by the
 * accessibility gate** beyond the group's name.
 */
const componentGroup = (componentName: string) =>
  PageElement.located(
    By.xpath(
      `(//*[@role='group'][@aria-label=${xpathLiteral(componentName)} or ` +
        `@aria-label=${xpathLiteral(`جز ${componentName}`)} or ` +
        `normalize-space(legend)=${xpathLiteral(componentName)}])[1]`,
    ),
  ).describedAs(`component group "${componentName}"`);

/**
 * ASSUMPTION: the preview that opens once a new daily BOM has been registered — a `mat-dialog`
 * (role `dialog`) named by its title «پیش‌نمایش آنالیز روزانه». The title carries a ZWNJ (U+200C)
 * between «پیش» and «نمایش», written as an escape so an editor cannot silently lose it. While the
 * dialog is open the CDK overlay marks the page behind it `aria-hidden`, so nothing in the list
 * underneath is reachable by role until it closes. Declared outside `BomsPage` because the other
 * preview locators scope themselves to it.
 */
const previewDialog = () =>
  PageElement.located(
    By.role('dialog', {
      name: 'پیش‌نمایش آنالیز روزانه',
      exact: true,
    }),
  ).describedAs('daily BOM preview');

/** ASSUMPTION: the preview's weight-difference table, by its accessible name. */
/**
 * One data row of the daily-BOM list. Structural selectors, **not protected by the accessibility
 * gate**: Angular Material puts `.mat-mdc-row` on every body row and `.mat-column-<def>` on every
 * cell of a `matColumnDef`, the same anchors `bom-reports-page.ts#orderNumberCells` uses. A renamed
 * column def fails nothing before the suite does.
 */
const listRows = () =>
  PageElements.located(By.css('tr.mat-mdc-row')).describedAs('daily BOM rows');

const ORDER_NUMBER_CELL = 'td.mat-column-orderNumber';
const TRACKING_NUMBER_CELL = 'td.mat-column-trackingNumber';

/**
 * A row whose daily BOM is resamplable (and whose viewer may manage) carries a «نمونه گیری مجدد»
 * button in its actions cell — scope with `.of(row)`. Since issue #135 it is a text button whose
 * visible text is its accessible name, matched by `:has-text`; the `aria-label` prefix still
 * covers the icon-button form it had before. Written with plain spaces, as the Gherkin writes it
 * — a ZWNJ («نمونه‌گیری») in the frontend's label would miss it.
 */
const resampleButton = () =>
  PageElement.located(
    By.css(
      'button[aria-label^="نمونه گیری مجدد"], button:has-text("نمونه گیری مجدد")',
    ),
  ).describedAs('resample button');

/**
 * The dialog a row's «جزئیات ویرایش» menu item opens (`common/row-actions.ts`; issue #135 moved it
 * from an icon button in the actions cell into the row's overflow menu). Found by role alone — it
 * is the only dialog open while it is up, the menu having closed on the click — so its head
 * («جزئیات ویرایش», subtitled «شماره سفارش …») is not pinned. Declared outside `BomsPage` because
 * its lines scope themselves to it.
 */
const editDetailsDialog = () =>
  PageElement.located(By.role('dialog')).describedAs('edit details dialog');

const previewTable = () =>
  PageElement.located(
    By.role('table', { name: 'اختلاف وزن مواد اولیه', exact: true }),
  )
    .of(previewDialog())
    .describedAs('preview weight-difference table');

/**
 * Lean Page Object for the daily-BOM list's *registration* surface — `/boms`
 * (`frontend/src/app/features/boms/...`). Locates elements and reports what they say — nothing
 * else; the behaviour that uses them lives in
 * `screenplay/bom-registration/{register,edit,delete}-bom.ts` and `bom-form.ts`.
 *
 * **`ui/bom-reports-page.ts` describes the same page**, from the bom-reporting feature's side —
 * `/boms` is one screen carrying both the report and the register/edit/delete actions. Only the
 * heading is shared between them, and it has to stay in step in both files.
 *
 * A daily BOM's composition is never freely typed or picked: the whole thing is cloned the
 * instant a standard BOM is chosen by its MI code — the same assumption
 * `standard-boms-page.ts`'s own class-level note makes about a standard BOM cloning a product's
 * composition — and the only thing a visitor can still edit per line is a material's weight; there
 * is no "add component"/"add material" control and no per-row `combobox` to choose which master
 * component or material a line references. Mirrors `standard-boms-page.ts`'s own shape throughout.
 */
export const BomsPage = {
  /** Matches `frontend/src/app/features/boms/boms-page.ts`'s real `<h1>`, which
   * `ui/bom-reports-page.ts#heading` also locates. */
  heading: () =>
    PageElement.located(
      By.role('heading', {
        name: 'آنالیز های روزانه',
        level: 1,
        exact: true,
      }),
    ).describedAs('page heading'),

  /** ASSUMPTION: the button that opens the "new daily BOM" form/dialog. */
  addButton: () =>
    PageElement.located(
      By.role('button', { name: 'افزودن آنالیز روزانه', exact: true }),
    ).describedAs('add daily BOM button'),

  /**
   * ASSUMPTION (issue #101, not built yet): «کد MI», a plain `mat-select` (ARIA `combobox`) driven
   * by the «شماره سفارش» typed above it — it offers only the MI codes assigned to that order, and is
   * pre-selected when the order has exactly one. Choosing a code clones that standard BOM's
   * composition into the form (the weight fields appear). Options read the MI code first («0001 —
   * لگراند»), so they are found by containing text (`bom-form.ts#SelectOption`). In the edit form it
   * offers the order's codes of the same product, and choosing another reloads the composition,
   * keeping the weights of matching component/material lines. An undefined order is told in the
   * form's `role="alert"` (`formError`). Replaces the old searchable «کد MI آنالیز استاندارد».
   */
  miCodeSelect: () =>
    PageElement.located(
      By.role('combobox', { name: 'کد MI', exact: true }),
    ).describedAs('MI code select'),

  /**
   * ASSUMPTION: «کد MI» is disabled (`aria-disabled="true"`) until the typed order's codes have
   * loaded — a `mat-select` with no options refuses to open. One option of it, by the MI code it
   * contains («0001 — لگراند»); `mat-option` sits in its own overlay pane, so it is not scoped to
   * the dialog. Angular Material's host element selector, ungated.
   */
  miCodeOption: (miCode: string) =>
    PageElement.located(By.cssContainingText('mat-option', miCode)).describedAs(
      `MI code option "${miCode}"`,
    ),

  /** ASSUMPTION: shared by the "new daily BOM" and "edit daily BOM" forms. */
  orderNumberField: () =>
    PageElement.located(
      By.role('textbox', { name: 'شماره سفارش', exact: true }),
    ).describedAs('order number field'),

  trackingNumberField: () =>
    PageElement.located(
      By.role('textbox', { name: 'شماره ردیابی', exact: true }),
    ).describedAs('tracking number field'),

  descriptionField: () =>
    PageElement.located(
      By.role('textbox', { name: 'توضیحات', exact: true }),
    ).describedAs('description field'),

  /**
   * ASSUMPTION (issue #73, not built yet): the edit form's textarea labelled «دلیل ویرایش» — in
   * edit mode only (the form opened from a row's «ویرایش» or from the preview's «ویرایش»), never
   * while registering or re-sampling. Its label is what the accessibility gate keeps honest. A 400
   * `edit-reason-required` shows «نوشتن دلیل ویرایش لازم است» on it and keeps the dialog open.
   */
  editReasonField: () =>
    PageElement.located(
      By.role('textbox', { name: 'دلیل ویرایش', exact: true }),
    ).describedAs('edit reason field'),

  /** ASSUMPTION: shared by the "new daily BOM" and "edit daily BOM" forms. */
  submitButton: () =>
    PageElement.located(
      By.role('button', { name: 'ثبت آنالیز', exact: true }),
    ).describedAs('submit button'),

  /**
   * ASSUMPTION: this feature validates more than one independent field (order number, tracking
   * number, per-material weight) that can each fail on their own, so this is a *collection* of
   * `<mat-error>`s rather than one fixed locator — mirrors
   * `standard-boms-page.ts#formErrors`. Every scenario here only ever invalidates one field at a
   * time, so the corresponding `Ensure*` tasks (`bom-form.ts`) just wait for the first one to
   * become visible, never asserting wording.
   */
  formErrors: () =>
    PageElements.located(By.css('mat-error')).describedAs('form field errors'),

  /**
   * The form's own ROOT-level error, distinct from `formErrors()`'s per-field `<mat-error>`s —
   * `bom-form-dialog.ts` renders it as `<p class="form-error" role="alert">`, the same mechanism
   * `products-page.ts#formError` already uses. Not every rejection lands on a named field: per
   * `frontend/src/app/features/boms/server-errors.ts#toFieldError`'s own comment, a material's
   * weight is validated client-side before a submit can even reach the server, so a weight error
   * the server *does* still report (the "leave every material weight empty" rule's own case — the
   * client-side `min()` validator doesn't flag an emptied, not-a-number field the way it flags an
   * explicit zero) has "no reliable field path" and falls through to this root error instead of a
   * `mat-error`.
   */
  formError: () =>
    PageElement.located(By.role('alert')).describedAs('form error'),

  /**
   * The weight field for one specific, named material — labelled `وزن «<material name>» (گرم)`,
   * the material's own name baked in the same way `editButton`/`deleteButton` interpolate the
   * order number. Addressed by name rather than by row: since a component is never rendered with
   * its own selectable identity, the material's name, fetched from the API before the form is
   * filled in (`register-bom.ts`), is the only reliable way to reach one specific weight field.
   * `<input type="number">` maps to ARIA role `spinbutton`, not `textbox`, the same reason
   * `standard-boms-page.ts#weightField` isn't one either.
   */
  weightField: (materialName: string) =>
    PageElement.located(
      By.role('spinbutton', {
        name: weightFieldName(materialName),
        exact: true,
      }),
    ).describedAs(`weight field for material "${materialName}"`),

  /**
   * The weight field of `materialName` within `componentName`'s group (issue #143) — for a form
   * whose composition holds the same material under two components, where the name alone is not
   * unique. See the module-level `componentGroup` for the ASSUMPTION it rests on.
   */
  weightFieldIn: (componentName: string, materialName: string) =>
    PageElement.located(
      By.role('spinbutton', {
        name: weightFieldName(materialName),
        exact: true,
      }),
    )
      .of(componentGroup(componentName))
      .describedAs(
        `weight field for material "${materialName}" of component "${componentName}"`,
      ),

  /** See the module-level `SAMPLE_LENGTH_LABEL`. */
  sampleLengthField: () =>
    PageElement.located(
      By.role('spinbutton', { name: SAMPLE_LENGTH_LABEL, exact: true }),
    ).describedAs('sample length field'),

  /**
   * ASSUMPTION (issue #143): the `<mat-error>` the form shows on «طول نمونه (سانتی‌متر)» when it is
   * empty, zero, negative or not a whole number. Reached through its `mat-form-field`
   * (`form-field.ts`), structural and ungated; the wording is not asserted.
   */
  sampleLengthError: () => errorOfFieldLabelled(SAMPLE_LENGTH_LABEL),

  /**
   * ASSUMPTION: the daily BOM list renders each row's order number as a table cell — the
   * feature's own natural, always-present identifying field (unlike the standard BOM's MI code, a
   * daily BOM's own MI-code lookup is never stored as one of its own fields — see
   * `bom-details.ts`'s own comment), mirroring `StandardBomsPage.standardBomNamed`.
   */
  bomNamed: (orderNumber: string) =>
    PageElement.located(
      By.role('cell', { name: orderNumber, exact: true }),
    ).describedAs(`daily BOM with order number "${orderNumber}"`),

  /** The delete confirmation's one filled button: «حذف آنالیز», naming what it deletes. (A row's own
   * edit and delete sit in its overflow menu — `common/row-actions.ts`.) */
  confirmDeleteButton: () =>
    PageElement.located(
      By.role('button', { name: 'حذف آنالیز', exact: true }),
    ).describedAs('confirm delete button'),

  /** See the module-level `listRows` above. */
  rows: listRows,

  /** The rows whose «شماره ردیابی» cell reads `trackingNumber`. Ungated — see `listRows`. */
  rowsWithTrackingNumber: (trackingNumber: string) =>
    listRows()
      .where(
        Text.of(PageElement.located(By.css(TRACKING_NUMBER_CELL))),
        equals(trackingNumber),
      )
      .describedAs(`daily BOM rows with tracking number "${trackingNumber}"`),

  /** The first row whose «شماره سفارش» cell reads `orderNumber`. Ungated — see `listRows`. */
  rowWithOrderNumber: (orderNumber: string) =>
    listRows()
      .where(
        Text.of(PageElement.located(By.css(ORDER_NUMBER_CELL))),
        equals(orderNumber),
      )
      .first()
      .describedAs(`daily BOM row "${orderNumber}"`),

  /** See the module-level `resampleButton` above. */
  resampleButton,

  /** See the module-level `editDetailsDialog` above. */
  editDetailsDialog,

  /**
   * ASSUMPTION (issue #73, not built yet): the lines of the open edit-details dialog — one
   * `listitem` per line, in order: a record's heading, then each of its changes, then the next
   * record's heading.
   */
  editDetailsLines: () =>
    PageElements.located(By.role('listitem'))
      .of(editDetailsDialog())
      .describedAs('edit details lines'),

  /**
   * Every material weight field of the open daily-BOM form, in rendered order — for the resample
   * form, which opens with the composition cloned and every weight empty, so a task can fill them
   * without knowing the material names. Since issue #143 the form holds a second `spinbutton`, «طول
   * نمونه (سانتی‌متر)», so the weight fields are told apart by their label, «وزن «…» (گرم)», read
   * off the `mat-form-field`'s `mat-label` — structural, ungated (the label text itself is gated).
   * No field outside the form carries such a label.
   */
  weightFields: () =>
    PageElements.located(
      By.xpath(
        "//mat-form-field[.//mat-label[starts-with(normalize-space(.), 'وزن «')]]//input",
      ),
    ).describedAs('material weight fields'),

  /** See the module-level `previewDialog` above. */
  previewDialog,

  /** See the module-level `previewTable` above. */
  previewTable,

  /**
   * ASSUMPTION: the preview table's column headers — a native `<table mat-table>`, the same
   * `thead th` / `tbody tr` / `td` structure the dashboard's lines table has
   * (`bom-dashboard-page.ts#cardLineHeaderCells`). Lines are read by header name, not position.
   * **Header text is not protected by the accessibility gate**, so a rename of «نام جز»,
   * «نام مواد اولیه», «وزن مواد اولیه» or «اختلاف وزن» fails nothing before the suite does.
   */
  previewHeaderCells: () =>
    PageElements.located(By.css('thead th'))
      .of(previewTable())
      .describedAs('preview column headers'),

  /** The preview table's body rows. Structural selector, ungated — see `previewHeaderCells`. */
  previewRows: () =>
    PageElements.located(By.css('tbody tr'))
      .of(previewTable())
      .describedAs('preview rows'),

  /** The cells of one preview row — scope with `.of(row)`. */
  previewRowCells: () =>
    PageElements.located(By.css('td')).describedAs('preview row cells'),

  /** The preview's one way out, the filled «بستن» in its footer, scoped to the dialog. Issue #113
   * renamed it from «تایید» (registering is not approving) and dropped the head's close button, so
   * the name is single within the dialog. */
  previewCloseButton: () =>
    PageElement.located(By.role('button', { name: 'بستن', exact: true }))
      .of(previewDialog())
      .describedAs('preview close button'),

  /** ASSUMPTION: the preview's «ویرایش» action, scoped to the dialog. */
  previewEditButton: () =>
    PageElement.located(By.role('button', { name: 'ویرایش', exact: true }))
      .of(previewDialog())
      .describedAs('preview edit button'),
};
