import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { applyEach, form, FormField, required, submit, validate } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';

import { ProductMaterialStandardWeightDto } from '../../api/model';
import { toLatinDigits } from '../../core/i18n/persian-numerals';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { AddedMaterial } from './composition-edit';

export interface StandardWeightsDialogData {
  /** Every standard BOM of the product, in the order the fields ask for them. */
  readonly standardBoms: readonly { readonly id: string; readonly miCode: string }[];
  /** The materials the edit adds (`addedMaterials`). */
  readonly materials: readonly AddedMaterial[];
}

/** `result[i]` is `materials[i]`'s weight on each standard BOM; nothing when declined. */
export type StandardWeightsDialogResult = ProductMaterialStandardWeightDto[][] | undefined;

const WEIGHT_REQUIRED = 'وزن استاندارد را وارد کنید.';

/** A weight as typed: Persian or Arabic-Indic digits and «٫» read as Latin; `undefined` unless it
 * is a positive number — no sign, exponent or grouping. */
export function parseStandardWeight(text: string): number | undefined {
  const value = toLatinDigits(text.trim()).replace(/٫/g, '.');
  if (!/^\d+(\.\d+)?$/.test(value)) {
    return undefined;
  }
  const weight = Number(value);
  return weight > 0 ? weight : undefined;
}

/**
 * Issue #136: the System Admin's correction of a product in use adds materials, and every standard
 * BOM of the product needs a standard weight for each — asked here, stacked over the product edit
 * dialog, before the correction confirmation. One field per added material and standard BOM,
 * labelled exactly «وزن استاندارد {material} جز {component} آنالیز استاندارد {miCode}» (the
 * acceptance suite finds each by that text). Every field is required and positive; «ادامه» stays
 * enabled and, refused, puts «وزن استاندارد را وارد کنید.» under each wrong field. A text input with
 * `inputmode="decimal"`, not `type="number"`, so Persian digits are read rather than dropped.
 */
@Component({
  selector: 'app-standard-weights-dialog',
  imports: [
    DialogHead,
    FormField,
    Icon,
    MatButton,
    MatDialogActions,
    MatDialogContent,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatLabel,
    MatSuffix,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      heading="وزن استاندارد مواد اولیه تازه"
      subtitle="فیلدهای ستاره‌دار الزامی است."
    />

    <form
      [appRevealFormErrors]="weightsForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <p class="standard-weights__intro">
          مواد اولیهٔ تازه به همهٔ آنالیزهای استاندارد این محصول افزوده می‌شود. وزن استاندارد هر
          کدام را در هر آنالیز استاندارد وارد کنید.
        </p>

        @for (weight of weightsForm.weights; track $index) {
          <mat-form-field appearance="outline">
            <mat-label>{{ fields[$index].label }}</mat-label>
            <input
              matInput
              type="text"
              inputmode="decimal"
              autocomplete="off"
              [formField]="weight"
            />
            <span matTextSuffix>گرم</span>
            @if (weight().touched() && weight().errors().length) {
              <mat-error>{{ weight().errors()[0].message }}</mat-error>
            }
          </mat-form-field>
        }
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" (click)="dialogRef.close(undefined)">
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit"><mat-icon appIcon="next" />ادامه</button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './standard-weights-dialog.scss',
})
export class StandardWeightsDialog {
  protected readonly dialogRef = inject(
    MatDialogRef<StandardWeightsDialog, StandardWeightsDialogResult>,
  );
  private readonly data = inject<StandardWeightsDialogData>(MAT_DIALOG_DATA);

  /** One field per material and standard BOM — the materials' order, then the standard BOMs'. */
  protected readonly fields = this.data.materials.flatMap((material, materialIndex) =>
    this.data.standardBoms.map((standardBom) => ({
      materialIndex,
      standardBomId: standardBom.id,
      label: `وزن استاندارد ${material.materialName} جز ${material.componentName} آنالیز استاندارد ${standardBom.miCode}`,
    })),
  );

  private readonly model = signal({ weights: this.fields.map(() => '') });

  protected readonly weightsForm = form(this.model, (path) => {
    applyEach(path.weights, (weight) => {
      required(weight, { message: WEIGHT_REQUIRED });
      validate(weight, ({ value }) =>
        value().trim() === '' || parseStandardWeight(value()) !== undefined
          ? undefined
          : { kind: 'positiveNumber', message: WEIGHT_REQUIRED },
      );
    });
  });

  protected onSubmit(): Promise<boolean> {
    return submit(this.weightsForm, async () => {
      const result: ProductMaterialStandardWeightDto[][] = this.data.materials.map(() => []);
      this.model().weights.forEach((text, index) => {
        const field = this.fields[index];
        result[field.materialIndex].push({
          standardBomId: field.standardBomId,
          weight: parseStandardWeight(text) ?? 0,
        });
      });
      this.dialogRef.close(result);
      return undefined;
    });
  }
}
