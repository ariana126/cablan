import { By, PageElement, PageElements } from '@serenity-js/web';

/**
 * Lean Page Object for the standard-BOM list's *registration* surface — `/standard-boms`
 * (`frontend/src/app/features/standard-boms/...`). Locates elements and reports what they say —
 * nothing else; the behaviour that uses them lives in
 * `screenplay/bom-registration/{register,edit,delete}-standard-bom.ts` and `standard-bom-form.ts`.
 *
 * **`ui/standard-bom-reports-page.ts` describes the same page**, from the bom-reporting feature's
 * side — `/standard-boms` is one screen carrying both the report and the register/edit/delete
 * actions. Only the heading is shared between them, and it has to stay in step in both files.
 *
 * A Standard BOM's composition is never freely typed or picked: the whole thing is cloned the
 * instant a product is chosen (`StandardBomFormDialog#onProductChange` on the frontend), and the
 * only thing a visitor can still edit per line is a material's weight — there is no "add
 * component"/"add material" control and no per-row `combobox` to choose which master component or
 * material a line references (`frontend/src/app/features/standard-boms/standard-bom-form-dialog.ts`
 * is the source of truth for this). Each component renders as its own accessible `group`, its
 * accessible name carrying the component's own name (`'جز ' + name`, not a fixed `'جز'`); each
 * material is a `<mat-form-field>` directly inside that group, with no nested "مواد اولیه" grouping
 * of its own.
 */
export const StandardBomsPage = {
  /** Matches `frontend/src/app/features/standard-boms/standard-boms-page.ts`'s real `<h1>`. */
  heading: () =>
    PageElement.located(
      By.role('heading', {
        name: 'آنالیز های استاندارد',
        level: 1,
        exact: true,
      }),
    ).describedAs('page heading'),

  /**
   * The registration form's own heading, «ثبت آنالیز استاندارد جدید» (`app-dialog-head`'s
   * `<h2 mat-dialog-title>`) — what tells the registration form from the edit one («ویرایش آنالیز
   * استاندارد <MI>»). Issue #128 opens it from `/products` too, where `heading()` is not on screen.
   */
  newStandardBomFormHeading: () =>
    PageElement.located(
      By.role('heading', { name: 'ثبت آنالیز استاندارد جدید', exact: true }),
    ).describedAs('new standard BOM form heading'),

  /** The form's «انصراف» (`mat-dialog-close`), shared by the registration and edit forms. */
  cancelButton: () =>
    PageElement.located(By.role('button', { name: 'انصراف', exact: true }))
      .of(PageElement.located(By.role('dialog')))
      .describedAs('cancel standard BOM form button'),

  /** ASSUMPTION: the button that opens the "new standard BOM" form/dialog. */
  addButton: () =>
    PageElement.located(
      By.role('button', { name: 'افزودن آنالیز استاندارد', exact: true }),
    ).describedAs('add standard BOM button'),

  /**
   * ASSUMPTION (MI, plan `2026-12-07-manufacturing-information.md`): chooses the MI a new standard
   * BOM is registered under — a searchable combobox «روش تولید (MI)» (issue #167) offering each MI as «<MI code> —
   * <product full name>»; choosing one shows that MI's composition, read-only, with a weight field
   * per material. Present only while registering, and absent when the form was opened for one MI.
   */
  miSelect: () =>
    PageElement.located(
      By.role('combobox', { name: 'روش تولید (MI)', exact: true }),
    ).describedAs('MI select'),

  /**
   * ASSUMPTION: the MI shown as text where it can't be changed (the form opened from an MI's offer,
   * its row's «تعریف آنالیز استاندارد», or «تعریف آنالیز مشابه») — a `<p>` in the dialog holding
   * «روش تولید (MI):» then «<MI code> — <product full name>». A structural anchor the accessibility gate
   * does not protect.
   */
  lockedMi: () =>
    PageElement.located(By.cssContainingText('p', 'روش تولید (MI):'))
      .of(PageElement.located(By.role('dialog')))
      .describedAs('locked MI of the standard BOM form'),

  /**
   * ASSUMPTION: the read-only composition of the open form — each component an accessible `group`
   * named «جز <name>», each weight field inside it; no picker or remove button for either.
   */
  componentGroup: (componentName: string) =>
    PageElement.located(
      By.role('group', { name: `جز ${componentName}`, exact: true }),
    )
      .of(PageElement.located(By.role('dialog')))
      .describedAs(`component group "${componentName}"`),

  /** Any control of the open form that would change its composition — a component or material
   * picker, or an add/remove button. None is expected. */
  compositionEditors: () =>
    PageElements.located(
      By.css(
        '[role="combobox"][aria-label="اسم جز"], [role="combobox"][aria-label="اسم مواد اولیه"], ' +
          'button[aria-label="افزودن جز"], button[aria-label="حذف جز"], ' +
          'button[aria-label="افزودن مواد اولیه"], button[aria-label="حذف مواد اولیه"]',
      ),
    )
      .of(PageElement.located(By.role('dialog')))
      .describedAs('composition editors of the standard BOM form'),

  /** ASSUMPTION: shared by the "new standard BOM" and "edit standard BOM" forms. */
  miCodeField: () =>
    PageElement.located(
      By.role('textbox', { name: 'کد MI', exact: true }),
    ).describedAs('MI code field'),

  /** `<input type="number">` maps to ARIA role `spinbutton`, not `textbox`. */
  standardLengthField: () =>
    PageElement.located(
      By.role('spinbutton', { name: 'متراژ استاندارد', exact: true }),
    ).describedAs('standard length field'),

  /**
   * A `mat-select` with two options (`فعال`/`غیرفعال`) and no default — which is what actually
   * satisfies "قانون: وضعیت فعال بودن ... باید ... مشخص شود": an untouched checkbox would already
   * read as an implicit `false`, indistinguishable from an explicit "غیرفعال", where this tri-state
   * combobox (unselected / فعال / غیرفعال) genuinely has nothing to default to. Driven via
   * `SelectOption` (`standard-bom-form.ts`), a `mat-select`.
   */
  activeToggle: () =>
    PageElement.located(
      By.role('combobox', { name: 'فعال بودن', exact: true }),
    ).describedAs('active toggle'),

  descriptionField: () =>
    PageElement.located(
      By.role('textbox', { name: 'توضیحات', exact: true }),
    ).describedAs('description field'),

  /** ASSUMPTION: shared by the "new standard BOM" and "edit standard BOM" forms. */
  submitButton: () =>
    PageElement.located(
      By.role('button', { name: 'ثبت آنالیز', exact: true }),
    ).describedAs('submit button'),

  /**
   * ASSUMPTION: unlike the single-field `ComponentsPage.dialogError()`/`MaterialsPage.dialogError()`,
   * this feature validates three independent fields (MI code, standard length, active) that
   * can each fail on their own, so this is a *collection* of `<mat-error>`s rather than one fixed
   * locator. Every scenario here only ever invalidates one field at a time, so the corresponding
   * `Ensure*` tasks (`standard-bom-form.ts`) just wait for the first one to become visible, the
   * same way the single-field pages only assert visibility, never wording.
   */
  formErrors: () =>
    PageElements.located(By.css('mat-error')).describedAs('form field errors'),

  /**
   * The standard weight field for one specific, named material — labelled
   * `وزن استاندارد «<material name>» (گرم)`, the material's own name baked in the same way
   * `editButton`/`deleteButton` interpolate the MI code. Addressed by name rather than by row: since
   * a component is never rendered with its own selectable identity (no `componentSelect`, no
   * per-material grouping — see the class-level note), the material's name, fetched from the API
   * before the form is filled in (`register-standard-bom.ts#FillInClonedMaterialWeights`), is the
   * only reliable way to reach one specific weight field. `<input type="number">` maps to ARIA role
   * `spinbutton`, not `textbox`, the same reason `standardLengthField()` isn't one either.
   */
  weightField: (materialName: string) =>
    PageElement.located(
      By.role('spinbutton', {
        name: `وزن استاندارد «${materialName}» (گرم)`,
        exact: true,
      }),
    ).describedAs(`weight field for material "${materialName}"`),

  /**
   * ASSUMPTION (MI, plan `2026-12-07-manufacturing-information.md`): every standard weight field of
   * the open form — one per line of the MI, each labelled «وزن استاندارد «<material>» (گرم)».
   */
  weightFields: () =>
    PageElements.located(By.role('spinbutton', { name: /^وزن استاندارد / }))
      .of(PageElement.located(By.role('dialog')))
      .describedAs('standard weight fields'),

  /**
   * ASSUMPTION: the `mat-form-field`s inside one component's group of the open form — each
   * material's weight field with its label and `mat-error`. Structural (`mat-form-field`), ungated.
   */
  weightFormFieldsIn: (componentName: string) =>
    PageElements.located(By.css('mat-form-field'))
      .of(StandardBomsPage.componentGroup(componentName))
      .describedAs(`weight form fields of component "${componentName}"`),

  /** A form field's `mat-error`. */
  fieldError: () =>
    PageElement.located(By.css('mat-error')).describedAs('field error'),

  /**
   * ASSUMPTION: the list's rows (`.mat-mdc-row`, structural, ungated) and their cells by column
   * header — «کد MI», «تاریخ ثبت» (Jalali) and «جاری» («بله» / «خیر») among them, so the several
   * standard BOMs of one MI can be told apart.
   */
  listRows: () =>
    PageElements.located(By.css('.mat-mdc-row')).describedAs(
      'standard BOM list rows',
    ),

  listColumnHeaders: () =>
    PageElements.located(By.role('columnheader')).describedAs(
      'standard BOM list column headers',
    ),

  cellsOfRow: () =>
    PageElements.located(By.role('cell')).describedAs("the row's cells"),

  /** ASSUMPTION: a row's actions menu trigger, «عملیات بیشتر برای <MI code>» (`common/row-actions.ts`)
   * — shared by every row of one MI, so it is reached through its row. */
  actionsButtonOfRow: () =>
    PageElement.located(
      By.role('button', { name: /^عملیات بیشتر برای / }),
    ).describedAs("the row's actions menu button"),

  /**
   * ASSUMPTION: the standard BOM list renders each row's MI code as a table cell — the feature's
   * own natural, always-present identifying field — mirroring `ProductsPage.productNamed()`.
   */
  standardBomNamed: (miCode: string) =>
    PageElement.located(
      By.role('cell', { name: miCode, exact: true }),
    ).describedAs(`standard BOM with MI code "${miCode}"`),

  /** The delete confirmation's one filled button: «حذف آنالیز», naming what it deletes. (A row's own
   * edit and delete sit in its overflow menu — `common/row-actions.ts`.) */
  confirmDeleteButton: () =>
    PageElement.located(
      By.role('button', { name: 'حذف آنالیز', exact: true }),
    ).describedAs('confirm delete button'),
};
