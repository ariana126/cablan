import { isPresent } from '@serenity-js/assertions';
import { By, PageElement, PageElements } from '@serenity-js/web';
import { SelectsPage } from './selects';

/** The offer a product registration opens — issue #128's, which offers an MI since products lost
 * their composition (plan `2026-12-07-manufacturing-information.md`, Global Constraints); its
 * accept button an add action since issue #167. */
const ACCEPT_MI_OFFER = 'بله، افزودن روش تولید (MI)';
const DECLINE_MI_OFFER = 'خیر';

/** The two choices of «نحوه نام‌گذاری». */
export type ProductNamingLabel = 'خودکار' | 'دستی';

/** The two choices of «روش ثبت» (issue #152). */
export type RegistrationWayLabel =
  'بر اساس خانواده و ویژگی‌ها' | 'محصول موقت (بدون طبقه‌بندی)';

/** Whichever dialog is open — one is, on this page, but for a confirmation stacked over it. */
const openDialog = () => PageElement.located(By.role('dialog'));

/**
 * Lean Page Object for `/products`' heading, toolbar, product form, delete confirmation and the MI
 * offer. The tree and the list are `product-tree-page.ts` and `product-list-page.ts`. Locates elements and reports what they say —
 * nothing else; the behaviour that uses them lives in
 * `screenplay/bom-registration/{register,edit,delete}-product.ts`, `similar-product.ts` and
 * `products-form.ts`. Everything is located by role and accessible name, except `fieldErrors`.
 *
 * The form's family, attribute selects, naming choices and submit button are issue #149's, confirmed
 * against `product-form-dialog.ts`, not yet against a rendered page.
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

  /** The heading of the same form classifying a starred product, «طبقه‌بندی «<full name>»». ASSUMPTION
   * until a suite run confirms it. */
  classifyFormHeading: (fullName: string) =>
    PageElement.located(
      By.role('heading', { name: `طبقه‌بندی «${fullName}»`, exact: true }),
    ).describedAs(`heading of the classification form of "${fullName}"`),

  /** The product form's «انصراف» (`mat-dialog-close`), scoped to the open dialog. */
  cancelButton: () =>
    PageElement.located(By.role('button', { name: 'انصراف', exact: true }))
      .of(openDialog())
      .describedAs('cancel product form button'),

  /** The dialog head's ×, named «بستن» — closes the form without saving. */
  closeButton: () =>
    PageElement.located(By.role('button', { name: 'بستن', exact: true }))
      .of(openDialog())
      .describedAs('close product form button'),

  /**
   * The toolbar's «محصول جدید» opens the new product form.
   */
  addButton: () =>
    PageElement.located(
      By.role('button', { name: 'محصول جدید', exact: true }),
    ).describedAs('new product button'),

  /**
   * «روش ثبت» (issue #152): the radio group above everything else in the new product form, there
   * only while temporary product registration is on. The markup contract of
   * `docs/superpowers/plans/2026-12-16-temporary-product-registration.md`: ASSUMPTION until a suite
   * run confirms it.
   */
  registrationWays: () =>
    PageElement.located(By.role('radiogroup', { name: 'روش ثبت', exact: true }))
      .of(openDialog())
      .describedAs('ways to register a product'),

  /** One of its radios; the classified way is preselected. ASSUMPTION, as `registrationWays`. */
  registrationWay: (label: RegistrationWayLabel) =>
    PageElement.located(By.role('radio', { name: label, exact: true }))
      .of(ProductsPage.registrationWays())
      .describedAs(`«${label}» way to register`),

  /** «نحوه نام‌گذاری» whole: a temporary product's form has none. */
  namingChoices: () =>
    PageElement.located(
      By.role('radiogroup', { name: 'نحوه نام‌گذاری', exact: true }),
    )
      .of(openDialog())
      .describedAs('product naming choices'),

  /**
   * «خانواده محصول»: a `mat-select` in the open form, offering each family by name. On an
   * edit it is read-only.
   */
  familySelect: () =>
    SelectsPage.selectNamed('خانواده محصول')
      .of(openDialog())
      .describedAs('product family select'),

  /**
   * One attribute of the chosen family: a `mat-select` labelled with the attribute's
   * name, drawn once the family is chosen, offering only the values the earlier ones allow.
   */
  attributeSelect: (attribute: string) =>
    SelectsPage.selectNamed(attribute)
      .of(openDialog())
      .describedAs(`«${attribute}» select`),

  /**
   * Manual naming's «نام کامل» — the form's one name field. It is not in the DOM in
   * automatic naming, where the live preview of the same name is an `<output>`, not a text box.
   */
  nameField: () =>
    PageElement.located(
      By.role('textbox', { name: 'نام کامل', exact: true }),
    ).describedAs('product name field'),

  /** Automatic naming's «نام کامل»: an `<output>` with the name the product will get. */
  fullNamePreview: () =>
    PageElement.located(By.role('status', { name: 'نام کامل', exact: true }))
      .of(openDialog())
      .describedAs('full name preview'),

  /** «مسیر در درخت»: an `<output>` with the path the product will be filed at. */
  pathPreview: () =>
    PageElement.located(
      By.role('status', { name: 'مسیر در درخت', exact: true }),
    )
      .of(openDialog())
      .describedAs('tree path preview'),

  /**
   * One choice of the form's «نحوه نام‌گذاری» (the word carries a ZWNJ): a
   * `mat-radio-group` named so, with «خودکار» and «دستی».
   */
  namingOption: (label: ProductNamingLabel) =>
    PageElement.located(By.role('radio', { name: label, exact: true }))
      .of(
        PageElement.located(
          By.role('radiogroup', { name: 'نحوه نام‌گذاری', exact: true }),
        ).of(openDialog()),
      )
      .describedAs(`«${label}» product naming`),

  /**
   * The product's own code, «کد», scoped to the open dialog. Only the edit form has it, pre-filled:
   * the system gives a new product its code (issue #148).
   */
  codeField: () =>
    PageElement.located(By.role('textbox', { name: 'کد', exact: true }))
      .of(openDialog())
      .describedAs('product code field'),

  /** Shared by the create and edit forms: «ذخیره», which replaced «ثبت محصول». */
  submitButton: () =>
    PageElement.located(By.role('button', { name: 'ذخیره', exact: true }))
      .of(openDialog())
      .describedAs('submit button'),

  /** A field's `mat-error` in the open dialog — what refuses a form whose only fault is a field
   * (an empty name), now that a product has no composition to raise the form's alert. */
  fieldErrors: () =>
    PageElements.located(By.css('mat-error'))
      .of(openDialog())
      .describedAs('product form field errors'),

  /** «افزودن جز» — the composition the product form had before MIs; a scenario checks it is gone. */
  addComponentButton: () =>
    PageElement.located(
      By.role('button', { name: 'افزودن جز', exact: true }),
    ).describedAs('add component button'),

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

  /** The offer's `<button>` «بله، افزودن روش تولید (MI)», as `miOffer`. Unique on the page. */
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
