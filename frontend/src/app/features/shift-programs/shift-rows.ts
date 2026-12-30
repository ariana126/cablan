import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { FieldTree, FormField } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';

import { Icon } from '../../ui/icon/icon';
import { CUSTOM_NAME, emptyShiftRow, PRESET_NAMES, ShiftRowModel } from './shift-row';

/**
 * The shifts of one day, a row each, in the program and the correction dialogs: «نام شیفت» (whose
 * «نام دلخواه» reveals a text field of that name), «از», «تا» and «حذف شیفت», then «افزودن شیفت».
 *
 * **The names are a contract** with the browser tests outside this project. A new row goes last, and
 * rows are never sorted while they are edited.
 */
@Component({
  selector: 'app-shift-rows',
  imports: [
    FormField,
    Icon,
    MatButton,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatLabel,
    MatOption,
    MatSelect,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (row of rows(); track $index; let index = $index) {
      <div class="shift-row">
        <div class="shift-row__names">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>نام شیفت</mat-label>
            <mat-select [formField]="row.name">
              @for (name of presetNames; track name) {
                <mat-option [value]="name">{{ name }}</mat-option>
              }
              <mat-option [value]="customName">نام دلخواه</mat-option>
            </mat-select>
            @if (row.name().touched() && row.name().errors().length) {
              <mat-error>{{ row.name().errors()[0].message }}</mat-error>
            }
          </mat-form-field>

          @if (row.name().value() === customName) {
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>نام دلخواه</mat-label>
              <input matInput type="text" autocomplete="off" [formField]="row.customName" />
              @if (row.customName().touched() && row.customName().errors().length) {
                <mat-error>{{ row.customName().errors()[0].message }}</mat-error>
              }
            </mat-form-field>
          }
        </div>

        <mat-form-field class="shift-row__time" appearance="outline" subscriptSizing="dynamic">
          <mat-label>از</mat-label>
          <input matInput type="text" autocomplete="off" [formField]="row.from" />
          @if (row.from().touched() && row.from().errors().length) {
            <mat-error>{{ row.from().errors()[0].message }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field class="shift-row__time" appearance="outline" subscriptSizing="dynamic">
          <mat-label>تا</mat-label>
          <input matInput type="text" autocomplete="off" [formField]="row.to" />
          @if (row.to().touched() && row.to().errors().length) {
            <mat-error>{{ row.to().errors()[0].message }}</mat-error>
          }
        </mat-form-field>

        <button
          matButton
          type="button"
          class="button--small shift-row__remove"
          (click)="remove(index)"
        >
          <mat-icon appIcon="delete" />
          حذف شیفت
        </button>
      </div>
    } @empty {
      <p class="shift-rows__empty">بدون شیفت؛ همه روز تعطیل است.</p>
    }

    <div>
      <button #addButton matButton="outlined" class="button--small" type="button" (click)="add()">
        <mat-icon appIcon="add" />
        افزودن شیفت
      </button>
    </div>
  `,
  styleUrl: './shift-rows.scss',
})
export class ShiftRows {
  readonly rows = input.required<FieldTree<ShiftRowModel[]>>();

  protected readonly presetNames = PRESET_NAMES;
  protected readonly customName = CUSTOM_NAME;

  private readonly addButton = viewChild.required('addButton', {
    read: ElementRef<HTMLButtonElement>,
  });

  protected add(): void {
    this.value().update((rows) => [...rows, emptyShiftRow()]);
  }

  /** The row's button goes with it, so focus moves to «افزودن شیفت». */
  protected remove(index: number): void {
    this.value().update((rows) => rows.filter((_row, position) => position !== index));
    this.addButton().nativeElement.focus();
  }

  private value(): WritableSignal<ShiftRowModel[]> {
    return this.rows()().value as WritableSignal<ShiftRowModel[]>;
  }
}
