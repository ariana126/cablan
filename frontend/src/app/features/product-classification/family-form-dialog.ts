import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { form, FormField, validate } from '@angular/forms/signals';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect, MatSelectChange } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';

import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { AppProductAttribute } from '../../core/products/product-attributes-gateway';
import { ProductFamiliesGateway } from '../../core/products/product-families-gateway';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { mapNamedFormError, NAME_REQUIRED } from './server-errors';

export interface FamilyFormDialogData {
  readonly attributes: readonly AppProductAttribute[];
}

interface FamilyFormModel {
  readonly name: string;
  readonly attributeIds: readonly string[];
}

/**
 * Defines a product family: its name and its attributes, in the order the product tree branches by.
 * Choosing in «افزودن ویژگی» appends one to the list. Closes with the family's id, so the page can
 * open it — its allowed values come next.
 */
@Component({
  selector: 'app-family-form-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    FormField,
    Icon,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatError,
    MatFormField,
    MatHint,
    MatIcon,
    MatIconButton,
    MatInput,
    MatLabel,
    MatOption,
    MatSelect,
    PersianNumberPipe,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      heading="خانواده جدید"
      subtitle="مقادیر مجاز هر ویژگی را پس از ثبت، در صفحهٔ خانواده تعیین می‌کنید."
    />

    <form
      [appRevealFormErrors]="familyForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        @if (familyForm().touched() && familyForm().errors().length) {
          <app-error-banner [message]="familyForm().errors()[0].message ?? ''" />
        }

        <mat-form-field appearance="outline">
          <mat-label>نام خانواده</mat-label>
          <input matInput [formField]="familyForm.name" autocomplete="off" />
          <mat-hint>نام خودکار همه محصولات خانواده با آن شروع می‌شود.</mat-hint>
          @if (familyForm.name().touched() && familyForm.name().errors().length) {
            <mat-error>{{ familyForm.name().errors()[0].message }}</mat-error>
          }
        </mat-form-field>

        <section class="part" aria-labelledby="family-form-attributes">
          <h3 id="family-form-attributes" class="part__heading">ویژگی‌ها، به ترتیب سطح درخت</h3>
          @if (chosen().length === 0) {
            <p class="part__note">هنوز ویژگی‌ای انتخاب نشده است.</p>
          } @else {
            <ol class="attributes">
              @for (attribute of chosen(); track attribute.id; let index = $index) {
                <li class="attributes__row">
                  <span class="attributes__level">{{ index + 1 | persianNumber }}</span>
                  <span class="attributes__name">{{ attribute.name }}</span>
                  <button
                    matIconButton
                    class="icon-button--small"
                    type="button"
                    [attr.aria-label]="'برداشتن ' + attribute.name"
                    (click)="remove(attribute.id)"
                  >
                    <mat-icon appIcon="close" />
                  </button>
                </li>
              }
            </ol>
          }

          <mat-form-field appearance="outline">
            <mat-label>افزودن ویژگی</mat-label>
            <mat-select
              [value]="null"
              [disabled]="available().length === 0"
              (selectionChange)="add($event)"
            >
              @for (attribute of available(); track attribute.id) {
                <mat-option [value]="attribute.id">{{ attribute.name }}</mat-option>
              }
            </mat-select>
            <mat-hint>
              @if (available().length === 0) {
                ویژگی دیگری تعریف نشده است؛ از «ویژگی جدید» در همین صفحه اضافه کنید.
              } @else {
                هر ویژگی که انتخاب شود به پایان فهرست می‌رود. ترتیب را بعداً هم می‌توان تغییر داد.
              }
            </mat-hint>
          </mat-form-field>
        </section>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="familyForm().submitting()">
          <mat-icon appIcon="save" />ذخیره
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrls: ['./form-dialog.scss', './family-form-dialog.scss'],
})
export class FamilyFormDialog {
  private readonly dialogRef = inject(MatDialogRef<FamilyFormDialog, string>);
  private readonly data = inject<FamilyFormDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProductFamiliesGateway);

  private readonly model = signal<FamilyFormModel>({ name: '', attributeIds: [] });

  protected readonly chosen = computed(() =>
    this.model().attributeIds.flatMap(
      (id) => this.data.attributes.find((attribute) => attribute.id === id) ?? [],
    ),
  );

  protected readonly available = computed(() =>
    this.data.attributes.filter(({ id }) => !this.model().attributeIds.includes(id)),
  );

  protected readonly familyForm = form(this.model, (path) => {
    validate(path.name, ({ value }) =>
      value().trim() === '' ? { kind: 'required', message: NAME_REQUIRED } : undefined,
    );
    // Said in the alert: the list is no field, so nothing under it could be marked.
    validate(path, ({ value }) =>
      value().attributeIds.length === 0
        ? { kind: 'noAttributes', message: 'دست‌کم یک ویژگی برای خانواده انتخاب کنید.' }
        : undefined,
    );
  });

  private readonly select = viewChild.required(MatSelect);

  protected add({ value }: MatSelectChange<string | null>): void {
    if (value === null) {
      return;
    }
    this.model.update((model) => ({ ...model, attributeIds: [...model.attributeIds, value] }));
    // Ready for the next one: the choice is in the list above, not in the field.
    this.select().value = null;
  }

  protected remove(id: string): void {
    this.model.update((model) => ({
      ...model,
      attributeIds: model.attributeIds.filter((attributeId) => attributeId !== id),
    }));
    this.select().focus();
  }

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.familyForm, async () => {
      const { name, attributeIds } = this.model();
      try {
        this.dialogRef.close(
          await firstValueFrom(
            this.gateway.register({ name: name.trim(), attributeIds: [...attributeIds] }),
          ),
        );
        return undefined;
      } catch (error) {
        return mapNamedFormError(error, this.familyForm.name);
      }
    });
  }
}
