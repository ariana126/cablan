import { Answerable } from '@serenity-js/core';
import { equals, isPresent } from '@serenity-js/assertions';
import { By, PageElement, PageElements, Value } from '@serenity-js/web';
import { errorOfFieldLabelled } from './form-field';

/** The offer a successful registration opens: «بله، تعریف آنالیز استاندارد» / «خیر» (plan, Global
 * Constraints). */
const ACCEPT_STANDARD_BOM_OFFER = 'بله، تعریف آنالیز استاندارد';

const openDialog = () =>
  PageElement.located(By.role('dialog')).describedAs('the open dialog');

/**
 * Lean Page Object for the MI page, `/manufacturing-instructions` («روش تولید (MI)», design
 * `docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`, plan task F2). Locates
 * elements and reports what they say — nothing else; the behaviour lives in
 * `screenplay/bom-registration/manufacturing-instruction*.ts`.
 *
 * **Every locator here is an ASSUMPTION until the frontend lands** (built in parallel). The plan
 * pins the heading, the dialog title, the row menu items and the offer's copy; the rest follows the
 * markup the composition editor had in the product form, which the plan says is **moved** here
 * unchanged: a component is a `role="group"` named «جز» holding the «اسم جز» searchable combobox,
 * «حذف جز», «افزودن مواد اولیه» and its material rows (`role="group"` «مواد اولیه», each with the
 * «اسم مواد اولیه» combobox and «حذف مواد اولیه»), plus «انتقال <component> به بالا / به پایین».
 */
export const ManufacturingInstructionsPage = {
  /** The plan's heading, «مدیریت روش‌های تولید (MI)» (with its ZWNJ; issue #167 added «(MI)»). */
  heading: () =>
    PageElement.located(
      By.role('heading', {
        name: 'مدیریت روش‌های تولید (MI)',
        level: 1,
        exact: true,
      }),
    ).describedAs('MI page heading'),

  /** The toolbar button opening the registration form, «افزودن روش تولید (MI)» (issue #167 — it
   * was «روش تولید جدید»). */
  addButton: () =>
    PageElement.located(
      By.role('button', { name: 'افزودن روش تولید (MI)', exact: true }),
    ).describedAs('new MI button'),

  /** The registration form's title, «ثبت روش تولید (MI) جدید» (issue #167) — «تعریف روش تولید (MI)
   * مشابه» opens the same form, pre-filled. */
  newMiFormHeading: () =>
    PageElement.located(
      By.role('heading', { name: 'ثبت روش تولید (MI) جدید', exact: true }),
    ).describedAs('new MI form heading'),

  /** ASSUMPTION: the product picker, «محصول» — an `app-searchable-select` offering each product as
   * «<full name> — <full code>», like the standard BOM form's picker did. */
  productSelect: () =>
    PageElement.located(By.role('combobox', { name: 'محصول', exact: true }))
      .of(openDialog())
      .describedAs('MI product picker'),

  /** The options the open product picker offers, each «<full name> — <full code>» (the overlay lives
   * outside the dialog, so unscoped; one picker is open at a time). */
  productOptions: () =>
    PageElements.located(By.role('option')).describedAs('product options'),

  /** ASSUMPTION: the product shown as text where it can't be changed (the form opened from a new
   * product's offer, `lockedProductId`) — «محصول: <full name>», a `<p>` in the dialog, like the
   * standard BOM form's locked product. A structural anchor the accessibility gate does not
   * protect. */
  lockedProduct: () =>
    PageElement.located(By.cssContainingText('p', 'محصول:'))
      .of(openDialog())
      .describedAs('locked product of the MI form'),

  /** ASSUMPTION: «کد MI», a text field. */
  miCodeField: () =>
    PageElement.located(By.role('textbox', { name: 'کد MI', exact: true }))
      .of(openDialog())
      .describedAs('MI code field'),

  /** ASSUMPTION: «متراژ استاندارد», a number field (`spinbutton`). */
  standardLengthField: () =>
    PageElement.located(
      By.role('spinbutton', { name: 'متراژ استاندارد', exact: true }),
    )
      .of(openDialog())
      .describedAs('MI standard length field'),

  /** «ثبت روش تولید (MI)», shared by the registration and edit forms (issue #167). */
  submitButton: () =>
    PageElement.located(
      By.role('button', { name: 'ثبت روش تولید (MI)', exact: true }),
    )
      .of(openDialog())
      .describedAs('submit MI button'),

  /** The form's «انصراف», scoped to the open dialog. */
  cancelButton: () =>
    PageElement.located(By.role('button', { name: 'انصراف', exact: true }))
      .of(openDialog())
      .describedAs('cancel MI form button'),

  /** ASSUMPTION: a field error of the open form (`mat-error`) — «کد MI», «متراژ استاندارد»,
   * «محصول» each show one when left empty. */
  fieldErrors: () =>
    PageElements.located(By.css('mat-error'))
      .of(openDialog())
      .describedAs('MI form field errors'),

  /** ASSUMPTION: the `mat-error` of the field labelled `label` («کد MI», «متراژ استاندارد»,
   * «محصول»), found through its `mat-form-field` (`ui/form-field.ts`). */
  fieldErrorOf: (label: string) => errorOfFieldLabelled(label),

  /** ASSUMPTION: the alert banner of the open form (`app-error-banner`, `role="alert"`) — a refusal
   * from the backend (a duplicate MI code, a composition rule) keeps the dialog open with it. */
  formAlert: () =>
    PageElement.located(By.role('alert'))
      .of(openDialog())
      .describedAs('MI form alert'),

  // -------------------------------------------------------------------------------------------
  // The composition editor — moved from the product form (plan F2).

  addComponentButton: () =>
    PageElement.located(By.role('button', { name: 'افزودن جز', exact: true }))
      .of(openDialog())
      .describedAs('add component button'),

  componentRows: () =>
    PageElements.located(By.role('group', { name: 'جز', exact: true }))
      .of(openDialog())
      .describedAs('component rows'),

  componentNameField: (row: Answerable<PageElement>) =>
    PageElement.located(By.role('combobox', { name: 'اسم جز', exact: true }))
      .of(row)
      .describedAs('component name field'),

  removeComponentButton: (row: Answerable<PageElement>) =>
    PageElement.located(By.role('button', { name: 'حذف جز', exact: true }))
      .of(row)
      .describedAs('remove component row button'),

  addMaterialButton: (componentRow: Answerable<PageElement>) =>
    PageElement.located(
      By.role('button', { name: 'افزودن مواد اولیه', exact: true }),
    )
      .of(componentRow)
      .describedAs('add material button'),

  materialRows: (componentRow: Answerable<PageElement>) =>
    PageElements.located(By.role('group', { name: 'مواد اولیه', exact: true }))
      .of(componentRow)
      .describedAs('material rows'),

  materialNameField: (materialRow: Answerable<PageElement>) =>
    PageElement.located(
      By.role('combobox', { name: 'اسم مواد اولیه', exact: true }),
    )
      .of(materialRow)
      .describedAs('material name field'),

  removeMaterialButton: (materialRow: Answerable<PageElement>) =>
    PageElement.located(
      By.role('button', { name: 'حذف مواد اولیه', exact: true }),
    )
      .of(materialRow)
      .describedAs('remove material row button'),

  /** The component row whose picker holds `name`. */
  componentRowNamed: (name: string) =>
    PageElements.located(By.role('group', { name: 'جز', exact: true }))
      .of(openDialog())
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

  /** The material row of `componentRow` whose picker holds `name`. */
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

  /** «انتقال <component> به بالا» — issue #122's move button, moved with the editor. */
  moveComponentUpButton: (componentName: string) =>
    PageElement.located(
      By.role('button', {
        name: `انتقال ${componentName} به بالا`,
        exact: true,
      }),
    ).describedAs(`move "${componentName}" up button`),

  // -------------------------------------------------------------------------------------------
  // The list

  /** ASSUMPTION: the MI list is a table whose MI code cell names the row. */
  miCodeCell: (miCode: string) =>
    PageElement.located(
      By.role('cell', { name: miCode, exact: true }),
    ).describedAs(`MI "${miCode}" in the list`),

  /** ASSUMPTION: the delete confirmation's filled button, «حذف روش تولید (MI)» (issue #167). */
  confirmDeleteButton: () =>
    PageElement.located(
      By.role('button', { name: 'حذف روش تولید (MI)', exact: true }),
    ).describedAs('confirm MI delete button'),

  // -------------------------------------------------------------------------------------------
  // The offer after a registration (plan, Global Constraints)

  /** The dialog asking «روش تولید با موفقیت ثبت شد. آیا می‌خواهید برای این روش تولید آنالیز
   * استاندارد تعریف کنید؟» — found as the open dialog holding the offer's «بله» button. */
  standardBomOffer: () =>
    PageElements.located(By.role('dialog'))
      .where(
        PageElement.located(
          By.role('button', { name: ACCEPT_STANDARD_BOM_OFFER, exact: true }),
        ),
        isPresent(),
      )
      .first()
      .describedAs('standard BOM offer'),

  acceptStandardBomOfferButton: () =>
    PageElement.located(
      By.role('button', { name: ACCEPT_STANDARD_BOM_OFFER, exact: true }),
    ).describedAs('accept standard BOM offer button'),

  declineStandardBomOfferButton: () =>
    PageElement.located(By.role('button', { name: 'خیر', exact: true }))
      .of(ManufacturingInstructionsPage.standardBomOffer())
      .describedAs('decline standard BOM offer button'),
};
