import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { ProductChange } from '../../core/products/classification-change';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { Icon } from '../../ui/icon/icon';

export interface ProductChangesDialogData {
  readonly changes: readonly ProductChange[];
}

const PATH_SEPARATOR = ' › ';

/**
 * «تایید تغییر محصولات» (issue #149): what a change of the product classification does to the
 * products already registered, before it is saved — how many get another full name, place in the
 * tree or full code, that the records of those in use change with them, and each product with what
 * becomes of it. Closes with `true` on «تایید و اعمال»; anything else applies nothing.
 */
@Component({
  selector: 'app-product-changes-dialog',
  imports: [DialogHead, Icon, MatButton, MatDialogActions, MatDialogContent, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head heading="تایید تغییر محصولات" />

    <!-- Focusable: a long list scrolls, and nothing in it takes focus. -->
    <mat-dialog-content class="stack stack--tight" tabindex="0">
      <p class="text">این تغییر روی {{ count(changes.length) }} اثر می‌گذارد. با تایید:</p>
      <ul class="effects">
        @for (effect of effects; track effect) {
          <li>{{ effect }}</li>
        }
        <li>نام محصولاتی که نام دستی دارند تغییر نمی‌کند.</li>
      </ul>
      @if (inUse > 0) {
        <p class="dialog-notice">
          <mat-icon appIcon="alert" />
          <span
            >برای {{ count(inUse) }} روش تولید ثبت شده است. با تایید، این تغییر در همهٔ اطلاعات و
            سوابق مرتبط هم اعمال می‌شود.</span
          >
        </p>
      }

      <ul class="changes" aria-label="محصولاتی که تغییر می‌کنند">
        @for (change of rows; track change.id) {
          <li class="change">
            <p class="change__name">{{ change.fullName }}</p>
            <dl class="change__facts">
              @if (change.newFullName; as name) {
                <div>
                  <dt>نام کامل تازه</dt>
                  <dd>{{ name }}</dd>
                </div>
              }
              @if (change.newPath; as path) {
                <div>
                  <dt>مسیر تازه</dt>
                  <dd>{{ path }}</dd>
                </div>
              }
              @if (change.newFullCode; as code) {
                <div>
                  <dt>کد کامل تازه</dt>
                  <dd>
                    <bdi class="cell-id" dir="ltr">{{ code }}</bdi>
                    (اکنون <bdi class="cell-id" dir="ltr">{{ change.fullCode }}</bdi
                    >)
                  </dd>
                </div>
              }
            </dl>
          </li>
        }
      </ul>
    </mat-dialog-content>

    <mat-dialog-actions class="dialog-footer">
      <button matButton type="button" cdkFocusInitial (click)="dialogRef.close(false)">
        <mat-icon appIcon="cancel" />انصراف
      </button>
      <button matButton="filled" type="button" (click)="dialogRef.close(true)">
        <mat-icon appIcon="check" />تایید و اعمال
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './product-changes-dialog.scss',
})
export class ProductChangesDialog {
  protected readonly dialogRef = inject(MatDialogRef<ProductChangesDialog, boolean>);
  protected readonly changes = inject<ProductChangesDialogData>(MAT_DIALOG_DATA).changes;

  /** Each product with only what becomes different about it. */
  protected readonly rows = this.changes.map((change) => {
    const newPath = change.newPath.join(PATH_SEPARATOR);
    return {
      id: change.id,
      fullName: change.fullName,
      fullCode: change.fullCode,
      newFullName: change.newFullName === change.fullName ? null : change.newFullName,
      newPath: newPath === change.path.join(PATH_SEPARATOR) ? null : newPath,
      newFullCode: change.newFullCode === change.fullCode ? null : change.newFullCode,
    };
  });

  protected readonly inUse = this.changes.filter(({ inUse }) => inUse).length;

  protected readonly effects = [
    { changed: this.rows.filter(({ newFullName }) => newFullName !== null), what: 'نام کامل' },
    { changed: this.rows.filter(({ newPath }) => newPath !== null), what: 'مسیر' },
    { changed: this.rows.filter(({ newFullCode }) => newFullCode !== null), what: 'کد کامل' },
  ].flatMap(({ changed, what }) =>
    changed.length > 0 ? [`${what} ${this.count(changed.length)} تغییر می‌کند.`] : [],
  );

  protected count(products: number): string {
    return `${formatPersianNumber(products)} محصول`;
  }
}
