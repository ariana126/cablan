import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { applyEach, form, FormField, required, submit } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import { MatOption } from '@angular/material/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect } from '@angular/material/select';
import { MatIcon } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import { RegisterStandardBomDto, UpdateStandardBomDto } from '../../api/model';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import {
  SearchableSelect,
  SearchableSelectOption,
} from '../../ui/searchable-select/searchable-select';
import { positiveNumber } from '../../core/forms/positive-number';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { AppManufacturingInstruction } from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import {
  AppStandardBom,
  StandardBomsGateway,
} from '../../core/standard-boms/standard-boms-gateway';
import {
  mapStandardBomFormError,
  StandardBomComponentLineFormModel,
  StandardBomFormModel,
} from './server-errors';
import { Icon } from '../../ui/icon/icon';

export type StandardBomFormDialogData =
  | {
      readonly mode: 'create';
      /** The MIs to pick from. */
      readonly mis: readonly AppManufacturingInstruction[];
      /** The MI to register the standard BOM for, fixed — the MI page's «تعریف آنالیز استاندارد»
       * and the offer right after registering an MI. Unset, the visitor picks one. */
      readonly lockedMiId?: string;
      /** «تعریف آنالیز مشابه» (issue #133): the standard BOM the new one starts as a copy of — for
       * the same MI, fixed, every weight and field pre-filled. */
      readonly source?: AppStandardBom;
    }
  | {
      readonly mode: 'edit';
      readonly standardBom: AppStandardBom;
    };

/**
 * A standard BOM weighs one MI (MI design): its composition is the MI's, read-only here — this form
 * collects one weight per line, plus «فعال بودن» and «توضیحات». The MI code and standard length are
 * the MI's too, shown, never typed. The MI never changes once registered, so in edit mode it renders
 * as a plain «روش تولید (MI): <MI code> — <product>» line, not a picker — as it does in create mode when
 * the opener fixes it (`lockedMiId`: the MI page, the offer after an MI's registration) and for a
 * similar standard BOM, which is always for its source's MI.
 */
@Component({
  selector: 'app-standard-bom-form-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    RevealFormErrors,
    FormField,
    Icon,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatLabel,
    MatOption,
    MatSelect,
    SearchableSelect,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      [heading]="
        data.mode === 'create'
          ? 'ثبت آنالیز استاندارد جدید'
          : 'ویرایش آنالیز استاندارد ' + data.standardBom.miCode
      "
      subtitle="فیلدهای ستاره‌دار الزامی است."
    />

    <form
      [appRevealFormErrors]="standardBomForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        <!-- A failure that belongs to no single field, at the top of the content. -->
        @if (standardBomForm().touched() && standardBomForm().errors().length) {
          <app-error-banner [message]="standardBomForm().errors()[0].message ?? ''" />
        }

        @if (fixedMi !== undefined) {
          <p class="mi-name"><strong>روش تولید (MI):</strong> {{ fixedMi.label }}</p>
        } @else {
          <app-searchable-select
            label="روش تولید (MI)"
            [field]="standardBomForm.manufacturingInstructionId"
            [options]="miOptions"
            (selected)="onMiChange($event)"
          />
        }

        @if (standardLength(); as length) {
          <p class="mi-length">متراژ استاندارد: {{ length }}</p>
        }

        <mat-form-field appearance="outline">
          <mat-label>فعال بودن</mat-label>
          <mat-select
            [formField]="standardBomForm.active"
            (selectionChange)="onActiveChange($event.value)"
          >
            <mat-option value="true">فعال</mat-option>
            <mat-option value="false">غیرفعال</mat-option>
          </mat-select>
          @if (standardBomForm.active().touched() && standardBomForm.active().errors().length) {
            <mat-error>{{ standardBomForm.active().errors()[0].message }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>توضیحات</mat-label>
          <textarea matInput [formField]="standardBomForm.description"></textarea>
        </mat-form-field>

        @if (standardBomForm.components.length === 0) {
          <p>ابتدا روش تولیدی را انتخاب کنید تا اجزای آن نمایش داده شود.</p>
        } @else {
          <div class="components stack--tight">
            @for (component of standardBomForm.components; track $index) {
              <fieldset
                class="component-row"
                role="group"
                [attr.aria-label]="'جز ' + component().value().name"
              >
                <legend>{{ component().value().name }}</legend>

                <div class="materials stack--tight">
                  @for (material of component.materials; track $index) {
                    <mat-form-field appearance="outline">
                      <mat-label>وزن استاندارد «{{ material().value().name }}» (گرم)</mat-label>
                      <input matInput type="number" step="any" [formField]="material.weight" />
                      @if (material.weight().touched() && material.weight().errors().length) {
                        <mat-error>{{ material.weight().errors()[0].message }}</mat-error>
                      }
                    </mat-form-field>
                  }
                </div>
              </fieldset>
            }
          </div>
        }
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="standardBomForm().submitting()">
          <mat-icon appIcon="check" />
          ثبت آنالیز
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './standard-bom-form-dialog.scss',
})
export class StandardBomFormDialog {
  private readonly dialogRef = inject(MatDialogRef<StandardBomFormDialog, boolean>);
  protected readonly data = inject<StandardBomFormDialogData>(MAT_DIALOG_DATA);
  private readonly standardBomsGateway = inject(StandardBomsGateway);

  private readonly mis = this.data.mode === 'create' ? this.data.mis : [];

  /** «<MI code> — <product full name>»: the MI picker's option, found by either. */
  protected readonly miOptions: readonly SearchableSelectOption[] = this.mis.map((mi) => ({
    value: mi.id,
    label: miLabel(mi),
  }));

  /** What the fields open with: the standard BOM being edited, or the one a new one copies. */
  private readonly prefill = this.data.mode === 'edit' ? this.data.standardBom : this.data.source;

  /** The MI shown as text — fixed once registered, by the opener, or a copy's — `undefined` when the
   * visitor picks one. */
  protected readonly fixedMi = fixedMiOf(this.data);

  private readonly model = signal<StandardBomFormModel>({
    manufacturingInstructionId: this.fixedMi?.id ?? '',
    active: this.prefill === undefined ? '' : this.prefill.active ? 'true' : 'false',
    description: this.prefill?.description ?? '',
    components: initialComponents(this.data, this.fixedMi?.id),
  });

  /** The chosen MI's standard length, in Persian digits — `''` until one is chosen. */
  protected readonly standardLength = computed(() => {
    const id = this.model().manufacturingInstructionId;
    const length =
      this.mis.find((mi) => mi.id === id)?.standardLength ?? this.prefill?.standardLength;
    return id === '' || length === undefined ? '' : formatPersianNumber(length);
  });

  protected readonly standardBomForm = form(this.model, (path) => {
    // "Must be explicit" is a registration-only rule (see `registring-standard-bom.feature`'s
    // "وضعیت فعال بودن آنالیز استاندارد باید هنگام ثبت توسط کاربر مشخص شود") — an edit always
    // starts pre-filled from the standard BOM's own current value, so there is nothing to force.
    if (this.data.mode === 'create') {
      required(path.manufacturingInstructionId, { message: 'روش تولید را انتخاب کنید.' });
      required(path.active, { message: 'وضعیت فعال بودن را مشخص کنید.' });
    }

    applyEach(path.components, (component) => {
      applyEach(component.materials, (material) => {
        positiveNumber(material.weight, { message: 'وزن را به صورت عدد مثبت وارد کنید.' });
      });
    });
  });

  /** The chosen MI's lines, every weight unset — another MI is another composition. */
  protected onMiChange(miId: string): void {
    const mi = this.mis.find((candidate) => candidate.id === miId);
    this.model.update((m) => ({
      ...m,
      manufacturingInstructionId: miId,
      components: mi ? componentsFromMi(mi) : [],
    }));
  }

  protected onActiveChange(value: '' | 'true' | 'false'): void {
    this.model.update((m) => ({ ...m, active: value }));
  }

  protected onSubmit(): Promise<boolean> {
    return submit(this.standardBomForm, async () => {
      try {
        if (this.data.mode === 'create') {
          await firstValueFrom(
            this.standardBomsGateway.register(toRegisterStandardBomDto(this.model())),
          );
        } else {
          await firstValueFrom(
            this.standardBomsGateway.update(
              this.data.standardBom.id,
              toUpdateStandardBomDto(this.model()),
            ),
          );
        }

        this.dialogRef.close(true);
        return undefined;
      } catch (error) {
        return mapStandardBomFormError(error, this.standardBomForm);
      }
    });
  }
}

/** «<MI code> — <product full name>». */
function miLabel(mi: { readonly miCode: string; readonly productName: string }): string {
  return `${mi.miCode} — ${mi.productName}`;
}

/** The MI a form cannot change: the edited standard BOM's, the opener's lock, or a copy's source's. */
function fixedMiOf(data: StandardBomFormDialogData): { id: string; label: string } | undefined {
  if (data.mode === 'edit') {
    return { id: data.standardBom.manufacturingInstructionId, label: miLabel(data.standardBom) };
  }
  if (data.source !== undefined) {
    return { id: data.source.manufacturingInstructionId, label: miLabel(data.source) };
  }
  const { lockedMiId } = data;
  const locked = data.mis.find((mi) => mi.id === lockedMiId);
  return locked === undefined ? undefined : { id: locked.id, label: miLabel(locked) };
}

/**
 * The lines a form opens with. An edit weighs its own standard BOM's lines; a copy, its source MI's
 * current lines with each weight the source holds for that line (none for a line the source lacks);
 * a fixed MI, its lines unweighed; a picker, nothing until an MI is chosen.
 */
function initialComponents(
  data: StandardBomFormDialogData,
  miId: string | undefined,
): StandardBomComponentLineFormModel[] {
  if (data.mode === 'edit') {
    return componentsFromStandardBom(data.standardBom);
  }
  const mi = data.mis.find((candidate) => candidate.id === miId);
  if (data.source !== undefined) {
    if (mi === undefined) {
      return componentsFromStandardBom(data.source);
    }
    const weightOf = (componentId: string, materialId: string): number =>
      data.source?.components
        .find((component) => component.id === componentId)
        ?.materials.find((material) => material.id === materialId)?.weight ?? 0;
    return componentsFromMi(mi).map((component) => ({
      ...component,
      materials: component.materials.map((material) => ({
        ...material,
        weight: weightOf(component.componentId, material.materialId),
      })),
    }));
  }
  return mi === undefined ? [] : componentsFromMi(mi);
}

function componentsFromMi(mi: AppManufacturingInstruction): StandardBomComponentLineFormModel[] {
  return mi.components.map((component) => ({
    componentId: component.id,
    name: component.name,
    materials: component.materials.map((material) => ({
      materialId: material.id,
      name: material.name,
      weight: 0,
    })),
  }));
}

function componentsFromStandardBom(
  standardBom: AppStandardBom,
): StandardBomComponentLineFormModel[] {
  return standardBom.components.map((component) => ({
    componentId: component.id,
    name: component.name,
    materials: component.materials.map((material) => ({
      materialId: material.id,
      name: material.name,
      weight: material.weight,
    })),
  }));
}

/** One weight per line of the MI, in its order. */
function toWeightsDto(components: readonly StandardBomComponentLineFormModel[]) {
  return components.flatMap((component) =>
    component.materials.map((material) => ({
      componentId: component.componentId,
      materialId: material.materialId,
      weight: material.weight,
    })),
  );
}

function toRegisterStandardBomDto(model: StandardBomFormModel): RegisterStandardBomDto {
  return {
    manufacturingInstructionId: model.manufacturingInstructionId,
    active: model.active === 'true',
    ...(model.description !== '' ? { description: model.description } : {}),
    weights: toWeightsDto(model.components),
  };
}

/** Never the MI: it is fixed once registered. */
function toUpdateStandardBomDto(model: StandardBomFormModel): UpdateStandardBomDto {
  return {
    active: model.active === 'true',
    ...(model.description !== '' ? { description: model.description } : {}),
    weights: toWeightsDto(model.components),
  };
}
