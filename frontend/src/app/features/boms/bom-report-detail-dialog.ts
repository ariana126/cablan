import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable,
} from '@angular/material/table';

import { EmptyState } from '../../ui/empty-state/empty-state';
import { AppBomDetail, BomReportGateway } from '../../core/boms/bom-report-gateway';
import { UNMEASURED_WEIGHT } from '../../core/boms/unmeasured-weight';
import { formatJalaliDateTime } from '../../core/date/jalali-datetime';
import {
  approvalStatusLabel,
  NO_MANAGEMENT_NOTE,
  reviewerLabel,
} from '../../core/i18n/approval-labels';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { Icon } from '../../ui/icon/icon';

const COMPOSITION_COLUMNS = ['componentName', 'materialName', 'weight'];

export interface BomReportDetailDialogData {
  readonly id: string;
  readonly orderNumber: string;
  /** Whether to offer the two write actions at all — `/boms` passes its own `canManage()`, so the
   * card and the list row hide them together rather than the card offering something the row does
   * not. A گزارشگیر reads this card and finds only "بستن". */
  readonly canManage: boolean;
}

/**
 * What the card hands back when the visitor picks one of its two write actions. The card itself
 * stays presentational — it opens no dialog and injects no write gateway; `/boms` reacts to this
 * result and runs the very same code path its own row buttons do.
 *
 * The `edit` variant carries the detail it has *already fetched*, so the page can hand it straight
 * to the form dialog instead of re-issuing the `GET /boms/:id` the row path has to make. `delete`
 * carries nothing: the page already knows the row's id and order number, which is all the
 * confirmation needs.
 */
export type BomReportDetailDialogResult =
  { readonly action: 'edit'; readonly detail: AppBomDetail } | { readonly action: 'delete' };

interface ComponentMaterialRow {
  readonly componentName: string;
  readonly materialName: string;
  readonly weight: number | null;
}

function toRows(detail: AppBomDetail): ComponentMaterialRow[] {
  return detail.components.flatMap((component) =>
    component.materials.map((material) => ({
      componentName: component.name,
      materialName: material.name,
      weight: material.weight,
    })),
  );
}

/**
 * A single daily BOM's full composition — "کاربر با مشاهده جزئیات یک آنالیز
 * روزانه، متراژ استاندارد، اجزا، مواد اولیه، توضیحات و جمع وزن مواد اولیه آن را می بیند"
 * (`reporting-bom.feature`). `totalWeight` is rendered exactly as the API returns it — it is
 * computed server-side, and this dialog never recomputes it from the rendered rows.
 *
 * **The card carries the same two write actions the list row does** (when `canManage`), so a visitor who opened it to
 * check a composition can act on what they just read without closing it and hunting for the row
 * again. Both close the card and hand the decision back to `/boms` (see
 * `BomReportDetailDialogResult`) rather than stacking a second modal on top of this one.
 *
 * Their accessible names are scoped to the daily BOM (`ویرایش آنالیز روزانه 1001`) rather than bare
 * verbs, because the list's own row buttons (`ویرایش 1001`) and the delete confirmation's button
 * (`حذف`) are in the DOM at the same time; all three have to stay tellable apart by name alone.
 */
@Component({
  selector: 'app-bom-report-detail-dialog',
  imports: [
    DialogHead,
    EmptyState,
    ErrorBanner,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatProgressBar,
    PersianNumberPipe,
    MatRow,
    MatRowDef,
    MatTable,
    Icon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      [heading]="'جزئیات آنالیز روزانه ' + data.orderNumber"
      [subtitle]="subtitle()"
    />

    <!-- Eight facts and the composition scroll on a short screen, and a scrolling region must be
         reachable from the keyboard (axe's scrollable-region-focusable). -->
    <mat-dialog-content class="stack" tabindex="0">
      @if (detailResource.isLoading()) {
        <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری جزئیات آنالیز روزانه" />
      } @else if (detailResource.error()) {
        <app-error-banner
          message="جزئیات آنالیز روزانه بارگذاری نشد."
          retryLabel="تلاش دوباره"
          (retry)="detailResource.reload()"
        />
      } @else if (detailResource.value(); as detail) {
        <!-- Key facts as tiles, three to a row: the label small and muted, the value in the card-title
             style; the two running texts take a row each. -->
        <dl class="detail-fields">
          <div class="detail-fields__tile stack stack--hair">
            <dt>متراژ استاندارد</dt>
            <dd class="detail-fields__value">{{ detail.standardLength | persianNumber }}</dd>
          </div>

          <!-- Issue #143: the sample the per-metre weights were measured on; «-» for a daily BOM
               registered before the sample length. -->
          <div class="detail-fields__tile stack stack--hair">
            <dt>طول نمونه (سانتی‌متر)</dt>
            <dd class="detail-fields__value">
              {{ detail.sampleLength === null ? '-' : (detail.sampleLength | persianNumber) }}
            </dd>
          </div>

          <div class="detail-fields__tile stack stack--hair">
            <dt>جمع وزن مواد اولیه (گرم)</dt>
            <dd class="detail-fields__value">{{ detail.totalWeight | persianNumber }}</dd>
          </div>

          <!-- Issue #131: a narrower list hides «کد MI» and «کنترلگر»; the details always say
               them, with the tracking number beside them. -->
          <div class="detail-fields__tile stack stack--hair">
            <dt>کد MI</dt>
            <dd class="detail-fields__value detail-fields__value--id">
              {{ detail.miCode }}
            </dd>
          </div>

          <!-- MI design: a daily BOM whose MI had no standard BOM at registration is compared with
               nothing; said so here, where the others need no word. -->
          @if (detail.standardBomId === null) {
            <div class="detail-fields__tile stack stack--hair">
              <dt>آنالیز استاندارد</dt>
              <dd class="detail-fields__value">بدون آنالیز استاندارد</dd>
            </div>
          }

          <div class="detail-fields__tile stack stack--hair">
            <dt>شماره ردیابی</dt>
            <dd class="detail-fields__value detail-fields__value--id">
              {{ detail.trackingNumber }}
            </dd>
          </div>

          <div class="detail-fields__tile stack stack--hair">
            <dt>کنترلگر</dt>
            <dd class="detail-fields__value">{{ detail.registeredBy }}</dd>
          </div>

          <div class="detail-fields__tile stack stack--hair">
            <dt>وضعیت تایید</dt>
            <dd class="detail-fields__value">{{ approvalStatusLabel(detail.approvalStatus) }}</dd>
          </div>

          <div class="detail-fields__tile detail-fields__tile--pair stack stack--hair">
            <dt>تایید/رد کننده</dt>
            <dd
              class="detail-fields__value"
              [class.detail-fields__value--none]="!detail.reviewedBy"
            >
              {{ reviewerLabel(detail.reviewedBy) }}
            </dd>
          </div>

          <div class="detail-fields__tile detail-fields__tile--wide stack stack--hair">
            <dt>توضیحات</dt>
            <dd
              class="detail-fields__value detail-fields__value--note"
              [class.detail-fields__value--none]="!detail.description"
            >
              {{ detail.description || '—' }}
            </dd>
          </div>

          <div class="detail-fields__tile detail-fields__tile--wide stack stack--hair">
            <dt>توضیحات مدیریت</dt>
            <dd
              class="detail-fields__value detail-fields__value--note"
              [class.detail-fields__value--none]="!detail.managementNote"
            >
              {{ detail.managementNote || NO_MANAGEMENT_NOTE }}
            </dd>
          </div>
        </dl>

        @if (rows().length === 0) {
          <app-empty-state message="این آنالیز روزانه هیچ جز یا ماده اولیه‌ای ندارد." />
        } @else {
          <div class="composition">
            <table mat-table [dataSource]="rows()" aria-label="اجزا و مواد اولیه">
              <ng-container matColumnDef="componentName">
                <th mat-header-cell *matHeaderCellDef>نام جز</th>
                <td mat-cell *matCellDef="let row">{{ row.componentName }}</td>
              </ng-container>

              <ng-container matColumnDef="materialName">
                <th mat-header-cell *matHeaderCellDef>نام مواد اولیه</th>
                <td mat-cell *matCellDef="let row">{{ row.materialName }}</td>
              </ng-container>

              <ng-container matColumnDef="weight">
                <th mat-header-cell *matHeaderCellDef>
                  <span class="cell-end">وزن مواد اولیه (گرم)</span>
                </th>
                <td mat-cell *matCellDef="let row">
                  <span class="cell-end">{{
                    row.weight === null ? unmeasured : (row.weight | persianNumber)
                  }}</span>
                </td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="compositionColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: compositionColumns"></tr>
            </table>
          </div>
        }
      }
    </mat-dialog-content>

    <!-- The record's own actions at the start, «بستن» at the end. -->
    <mat-dialog-actions class="dialog-footer dialog-footer--split">
      <span class="dialog-footer__group">
        @if (data.canManage && detailResource.hasValue()) {
          <button
            matButton
            type="button"
            [attr.aria-label]="'ویرایش آنالیز روزانه ' + data.orderNumber"
            (click)="onEdit()"
          >
            <mat-icon>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M4 20l4-1L19 8l-3-3L5 16z" />
              </svg>
            </mat-icon>
            ویرایش
          </button>
          <button
            matButton
            class="button--danger"
            type="button"
            [attr.aria-label]="'حذف آنالیز روزانه ' + data.orderNumber"
            (click)="onDelete()"
          >
            <mat-icon>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M4 7h16M10 11v6M14 11v6" />
                <path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
              </svg>
            </mat-icon>
            حذف
          </button>
        }
      </span>
      <button matButton="outlined" type="button" mat-dialog-close>
        <mat-icon appIcon="close" />بستن
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './bom-report-detail-dialog.scss',
})
export class BomReportDetailDialog {
  protected readonly data = inject<BomReportDetailDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef =
    inject<MatDialogRef<BomReportDetailDialog, BomReportDetailDialogResult>>(MatDialogRef);
  private readonly gateway = inject(BomReportGateway);
  protected readonly compositionColumns = COMPOSITION_COLUMNS;
  protected readonly unmeasured = UNMEASURED_WEIGHT;
  protected readonly approvalStatusLabel = approvalStatusLabel;
  protected readonly reviewerLabel = reviewerLabel;
  protected readonly NO_MANAGEMENT_NOTE = NO_MANAGEMENT_NOTE;

  protected readonly detailResource = rxResource({
    params: () => ({ id: this.data.id }),
    stream: ({ params }) => this.gateway.get(params.id),
  });

  /** Product and registration time under the title, once the detail is in. */
  protected readonly subtitle = computed(() => {
    if (!this.detailResource.hasValue()) {
      return undefined;
    }
    const detail = this.detailResource.value();
    const registered = new Date(detail.registeredAt);
    return Number.isNaN(registered.getTime())
      ? detail.productName
      : `${detail.productName}، ثبت در ${formatJalaliDateTime(registered)}`;
  });

  protected readonly rows = () =>
    this.detailResource.hasValue() ? toRows(this.detailResource.value()) : [];

  /** Reads the loaded detail rather than taking it as a template argument: `value()` throws while
   * the resource is in an error state, so the template reaches it through `hasValue()` and never
   * binds it. The guard below is what that costs — the button does not render without a value. */
  protected onEdit(): void {
    const detail = this.detailResource.value();
    if (detail === undefined) {
      return;
    }
    this.dialogRef.close({ action: 'edit', detail });
  }

  protected onDelete(): void {
    this.dialogRef.close({ action: 'delete' });
  }
}
