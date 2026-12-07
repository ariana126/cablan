import { By, PageElement } from '@serenity-js/web';
import { errorOfFieldLabelled, inputOfFieldLabelled } from './form-field';
import { tehranJalaliDateTimeOf } from '../common/jalali-datetime';
import { toPersianDigits } from '../common/persian-digits';

/**
 * Lean Page Object for the product edit dialog's **standard weights dialog** (issue #136): when the
 * System Admin's edit of a product in use adds materials (a material to a component, or a component
 * with its materials), «ثبت» opens this dialog stacked over the edit dialog, asking for the standard
 * weight of each added material on each standard BOM of the product, before the correction
 * confirmation (`correction-confirmation-dialog.ts`).
 *
 * Every locator here is an ASSUMPTION until the frontend lands — taken from the design's markup
 * contract (`docs/superpowers/specs/2026-11-28-system-admin-product-composition-correction-design.md`):
 * a `mat-dialog` (role `dialog`) titled «وزن استاندارد مواد اولیه تازه»; one number field per
 * (standard BOM × added material), labelled exactly «وزن استاندارد {material} جز {component}
 * آنالیز استاندارد {registeredAt}» (`standardBomLabelOf`), required — an empty one shows its `mat-error` «وزن استاندارد را وارد
 * کنید.» when «ادامه» is pressed, and the dialog stays; footer «انصراف» / «ادامه».
 *
 * The fields and their errors are reached through their `mat-form-field` by the label text
 * (`form-field.ts`): the label is gated by the accessibility check, the `mat-form-field` /
 * `mat-error` anchors are not.
 */
const dialog = () =>
  PageElement.located(
    By.role('dialog', { name: 'وزن استاندارد مواد اولیه تازه', exact: true }),
  ).describedAs('standard weights dialog');

/** The exact label of one weight field. */
export const standardWeightLabel = (line: {
  materialName: string;
  componentName: string;
  /** The standard BOM, as the dialog names it: its registration time (`standardBomLabelOf`). */
  standardBom: string;
}): string =>
  `وزن استاندارد ${line.materialName} جز ${line.componentName} آنالیز استاندارد ${line.standardBom}`;

/**
 * A standard BOM as the dialog names it: its registration time as a person in Tehran reads it, in
 * Persian digits (the frontend's rule for dates a visitor reads) — «۱۴۰۵/۰۹/۱۰ ۰۸:۰۰». The date alone
 * would not tell two standard BOMs of one MI registered on one day apart.
 */
export const standardBomLabelOf = (registeredAt: string): string =>
  toPersianDigits(tehranJalaliDateTimeOf(registeredAt));

export const StandardWeightsDialog = {
  dialog,

  /** The number field labelled `label` (`standardWeightLabel`). */
  weightField: (label: string) => inputOfFieldLabelled(label),

  /** The `mat-error` of the field labelled `label`. */
  weightError: (label: string) => errorOfFieldLabelled(label),

  /** Any field error the dialog shows — what tells a refused «ادامه» from an accepted one. */
  anyError: () =>
    PageElement.located(By.css('mat-error'))
      .of(dialog())
      .describedAs('a standard weight error'),

  /** «ادامه» — on to the correction confirmation. */
  continueButton: () =>
    PageElement.located(By.role('button', { name: 'ادامه', exact: true }))
      .of(dialog())
      .describedAs('continue button of the standard weights dialog'),

  /** «انصراف» — back to the edit dialog, nothing sent. */
  cancelButton: () =>
    PageElement.located(By.role('button', { name: 'انصراف', exact: true }))
      .of(dialog())
      .describedAs('cancel button of the standard weights dialog'),
};
