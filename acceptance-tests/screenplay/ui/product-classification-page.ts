import { By, PageElement } from '@serenity-js/web';
import { SelectsPage } from './selects';

/**
 * Lean Page Object for `/product-classification` («طبقه‌بندی محصولات», its families and attributes),
 * a family's page below it (`/product-classification/families/:id`) and the dialogs they open.
 * Locates elements only; the behaviour is
 * `screenplay/bom-registration/product-classification-form.ts`.
 *
 * Every name here is the plan's "Accessible names"
 * (`docs/superpowers/plans/2026-12-15-product-classification.md`), confirmed against the frontend's
 * source, not yet against a rendered page.
 */

const button = (name: string) =>
  PageElement.located(By.role('button', { name, exact: true })).describedAs(
    `«${name}» button`,
  );

const region = (name: string) =>
  PageElement.located(By.role('region', { name, exact: true })).describedAs(
    `«${name}» section`,
  );

/** Whichever dialog is open. A confirmation stacked over a form makes it two, so this finds only what
 * one of them alone has («ذخیره» is the form's); «انصراف» is in both. */
const openDialog = () => PageElement.located(By.role('dialog'));

const changeConfirmation = () =>
  PageElement.located(
    By.role('dialog', { name: 'تایید تغییر محصولات', exact: true }),
  ).describedAs('product change confirmation');

const removeAttributeConfirmation = () =>
  PageElement.located(
    By.role('dialog', { name: 'برداشتن ویژگی', exact: true }),
  ).describedAs('attribute removal confirmation');

/** Whichever confirmation a change of the tree or the classification asks for: this one, or issue
 * #110's of a correction (`ui/correction-confirmation-dialog.ts`). */
const anyConfirmation = () =>
  PageElement.located(
    By.role('dialog', {
      name: /^(تایید تغییر محصولات|اعمال در اطلاعات و سوابق مرتبط)$/,
    }),
  ).describedAs('confirmation of the change');

/** The family page's two orders. */
export type OrderSection = 'ترتیب در درخت' | 'ترتیب در نام';

export const ProductClassificationPage = {
  /** The page's `h1`. */
  heading: () =>
    PageElement.located(
      By.role('heading', {
        name: 'طبقه‌بندی محصولات',
        level: 1,
        exact: true,
      }),
    ).describedAs('product classification heading'),

  newFamilyButton: () => button('خانواده جدید'),

  // -------------------------------------------------------------------------------------------
  // «ثبت محصول موقت» (issue #152), a section only the System Admin sees

  /** The section's one `switch`, whose `aria-checked` is the saved state: it moves only once the
   * server has answered. The markup contract of
   * `docs/superpowers/plans/2026-12-16-temporary-product-registration.md`: ASSUMPTION until a suite
   * run confirms it. */
  temporaryProductSwitch: () =>
    PageElement.located(
      By.role('switch', { name: 'ثبت محصول موقت', exact: true }),
    )
      .of(region('ثبت محصول موقت'))
      .describedAs('temporary product registration switch'),

  /** What the section says when the switch could not be changed. ASSUMPTION, as the switch. */
  temporaryProductAlert: () =>
    PageElement.located(By.role('alert'))
      .of(region('ثبت محصول موقت'))
      .describedAs('temporary product registration alert'),

  familyLink: (family: string) =>
    PageElement.located(
      By.role('link', { name: family, exact: true }),
    ).describedAs(`family "${family}" link`),

  /** Every value's buttons are in the page at once, whichever attribute they are of, so one value
   * name must belong to one attribute where a step uses this. */
  renameValueButton: (value: string) => button(`تغییر نام مقدار ${value}`),

  // -------------------------------------------------------------------------------------------
  // Family and value dialogs

  familyNameField: () =>
    PageElement.located(
      By.role('textbox', { name: 'نام خانواده', exact: true }),
    ).describedAs('family name field'),

  /** Choosing an attribute appends it to the dialog's list. */
  addAttributeSelect: () =>
    SelectsPage.selectNamed('افزودن ویژگی')
      .of(openDialog())
      .describedAs('«افزودن ویژگی» select'),

  valueNameField: () =>
    PageElement.located(
      By.role('textbox', { name: 'نام مقدار', exact: true }),
    ).describedAs('value name field'),

  saveButton: () =>
    button('ذخیره').of(openDialog()).describedAs('dialog save button'),

  // -------------------------------------------------------------------------------------------
  // A family's page

  /** Each order is a named `region` with its own move buttons and «ذخیره ترتیب». */
  orderSection: region,

  moveUpButton: (section: OrderSection, attribute: string) =>
    button(`بالا بردن ${attribute}`)
      .of(region(section))
      .describedAs(`move "${attribute}" up`),

  saveOrderButton: (section: OrderSection) =>
    button('ذخیره ترتیب')
      .of(region(section))
      .describedAs(`«${section}» save button`),

  addAttributeButton: () => button('افزودن ویژگی'),

  /** In the attribute's row; it asks `removeAttributeConfirmation` first. */
  removeAttributeButton: (attribute: string) =>
    button(`برداشتن ویژگی ${attribute}`).of(region('ترتیب در درخت')),

  removeAttributeConfirmation,

  /** «برداشتن ویژگی», the confirmation's own button. Exact, and scoped to it: every row's button
   * starts with the same words. */
  confirmRemoveAttributeButton: () =>
    button('برداشتن ویژگی')
      .of(removeAttributeConfirmation())
      .describedAs('confirm removing the attribute button'),

  // -------------------------------------------------------------------------------------------
  // Add-attribute dialog

  attributeToAddSelect: () =>
    SelectsPage.selectNamed('ویژگی')
      .of(openDialog())
      .describedAs('attribute to add select'),

  placeInTheTreeSelect: () =>
    SelectsPage.selectNamed('جایگاه در درخت')
      .of(openDialog())
      .describedAs('place in the tree select'),

  allowedValueCheckbox: (value: string) =>
    PageElement.located(By.role('checkbox', { name: value, exact: true }))
      .of(openDialog())
      .describedAs(`«${value}» checkbox`),

  shownInNameCheckbox: (value: string) =>
    PageElement.located(
      By.role('checkbox', { name: `نمایش ${value} در نام`, exact: true }),
    )
      .of(openDialog())
      .describedAs(`«نمایش ${value} در نام» checkbox`),

  /** One per product of the family, labelled with its full name. */
  productValueSelect: (productFullName: string) =>
    SelectsPage.selectNamed(productFullName)
      .of(openDialog())
      .describedAs(`value of product "${productFullName}"`),

  // -------------------------------------------------------------------------------------------
  // «مقادیر مجاز»

  allowedValuesSection: () => region('مقادیر مجاز'),

  listAttributeSelect: () =>
    SelectsPage.selectNamed('ویژگی')
      .of(region('مقادیر مجاز'))
      .describedAs('attribute of the allowed values'),

  listBranchSelect: () =>
    SelectsPage.selectNamed('شاخه')
      .of(region('مقادیر مجاز'))
      .describedAs('branch of the allowed values'),

  listedValueCheckbox: (value: string) =>
    PageElement.located(By.role('checkbox', { name: value, exact: true }))
      .of(region('مقادیر مجاز'))
      .describedAs(`allowed value «${value}» checkbox`),

  saveAllowedValuesButton: () => button('ذخیره مقادیر'),

  // -------------------------------------------------------------------------------------------
  // Confirmations

  changeConfirmation,

  confirmChangeButton: () =>
    button('تایید و اعمال')
      .of(changeConfirmation())
      .describedAs('confirm the change button'),

  anyConfirmation,

  declineButton: () =>
    button('انصراف')
      .of(anyConfirmation())
      .describedAs('decline the change button'),
};
