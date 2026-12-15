import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';

import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import {
  AppProductAttribute,
  ProductAttributesGateway,
} from '../../core/products/product-attributes-gateway';
import {
  AppProductFamily,
  ProductFamiliesGateway,
} from '../../core/products/product-families-gateway';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { AddAttributeDialog, AddAttributeDialogData } from './add-attribute-dialog';
import { AllowedValuesSection } from './allowed-values-section';
import { AttributeOrderSection } from './attribute-order-section';
import { DeleteDialog, DeleteDialogData } from './delete-dialog';
import { openNameDialog } from './name-dialogs';

/**
 * `/product-classification/families/:id`: one family's structure (issue #149) — the values it
 * allows, the order of its attributes in the tree and in names — and its name, attributes and
 * removal. Each section saves by itself; a reload keeps what another one has not saved yet.
 */
@Component({
  selector: 'app-product-family-page',
  imports: [
    AllowedValuesSection,
    AttributeOrderSection,
    ErrorBanner,
    Icon,
    MatButton,
    MatIcon,
    MatProgressBar,
    PageHeader,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <div class="stack stack--tight">
        <a matButton class="back" routerLink="/product-classification">
          <mat-icon appIcon="back" />بازگشت به طبقه‌بندی محصولات
        </a>
        <app-page-header
          [heading]="family()?.name ?? 'خانواده محصول'"
          [description]="description()"
        >
          @if (family(); as current) {
            <button
              pageHeaderActions
              matButton
              class="button--danger"
              type="button"
              (click)="deleteFamily(current)"
            >
              <mat-icon appIcon="delete" />حذف خانواده
            </button>
          }
          @if (family(); as current) {
            <button pageHeaderActions matButton type="button" (click)="rename(current)">
              <mat-icon appIcon="edit" />تغییر نام خانواده
            </button>
          }
          @if (family(); as current) {
            <button
              pageHeaderActions
              matButton="outlined"
              type="button"
              (click)="addAttribute(current)"
            >
              <mat-icon appIcon="add" />افزودن ویژگی
            </button>
          }
        </app-page-header>
      </div>

      @if (forbidden()) {
        <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
      } @else if (failed()) {
        <app-error-banner
          message="خانواده محصول بارگذاری نشد."
          retryLabel="تلاش دوباره"
          (retry)="reload()"
        />
      } @else if (firstLoad()) {
        <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری خانواده محصول" />
      } @else {
        @if (family(); as current) {
          <app-allowed-values-section
            [family]="current"
            [attributes]="attributes()"
            (saved)="reload()"
          />
          <div class="orders">
            <app-attribute-order-section
              [family]="current"
              order="tree"
              (saved)="reload()"
              (remove)="removeAttribute(current, $event)"
            />
            <app-attribute-order-section [family]="current" order="name" (saved)="reload()" />
          </div>
        } @else {
          <app-error-banner
            message="این خانواده پیدا نشد."
            detail="شاید حذف شده باشد. از «بازگشت به طبقه‌بندی محصولات» خانوادهٔ دیگری را باز کنید."
          />
        }
      }
    </div>
  `,
  styleUrl: './product-family-page.scss',
})
export class ProductFamilyPage {
  private readonly familiesGateway = inject(ProductFamiliesGateway);
  private readonly attributesGateway = inject(ProductAttributesGateway);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  /** The route's `:id`, bound by `withComponentInputBinding()`. */
  readonly id = input.required<string>();

  private readonly familiesResource = rxResource({
    stream: () => this.familiesGateway.list(),
    defaultValue: [] as AppProductFamily[],
  });
  private readonly attributesResource = rxResource({
    stream: () => this.attributesGateway.list(),
    defaultValue: [] as AppProductAttribute[],
  });

  protected readonly family = computed(() =>
    this.familiesResource.hasValue()
      ? this.familiesResource.value().find(({ id }) => id === this.id())
      : undefined,
  );
  protected readonly attributes = computed(() =>
    this.attributesResource.hasValue() ? this.attributesResource.value() : [],
  );

  private readonly errors = computed(() =>
    [this.familiesResource.error(), this.attributesResource.error()].filter(
      (error) => error !== undefined,
    ),
  );
  protected readonly failed = computed(() => this.errors().length > 0);
  protected readonly forbidden = computed(() =>
    this.errors().some((error) => error instanceof HttpErrorResponse && error.status === 403),
  );
  protected readonly firstLoad = computed(
    () =>
      this.familiesResource.status() === 'loading' ||
      this.attributesResource.status() === 'loading',
  );

  protected readonly description = computed(() => {
    const family = this.family();
    if (family === undefined) {
      return undefined;
    }
    return family.productCount === 0
      ? 'هنوز محصولی در این خانواده ثبت نشده است.'
      : `${formatPersianNumber(family.productCount)} محصول در این خانواده ثبت شده است؛ پیش از هر تغییری که روی آن‌ها اثر بگذارد، فهرستشان برای تایید نشان داده می‌شود.`;
  });

  protected reload(): void {
    this.familiesResource.reload();
    this.attributesResource.reload();
  }

  protected rename({ id, name }: AppProductFamily): void {
    openNameDialog(this.dialog, {
      heading: 'تغییر نام خانواده',
      label: 'نام خانواده',
      name,
      hint: 'نام خودکار همه محصولات خانواده با آن شروع می‌شود.',
      save: (newName, confirmed) => this.familiesGateway.update(id, { name: newName }, confirmed),
    }).subscribe(() => this.reload());
  }

  protected addAttribute(family: AppProductFamily): void {
    this.dialog
      .open<AddAttributeDialog, AddAttributeDialogData, boolean>(AddAttributeDialog, {
        data: { family, attributes: this.attributes() },
      })
      .afterClosed()
      .subscribe((saved) => {
        if (saved) {
          this.reload();
        }
      });
  }

  protected removeAttribute(
    family: AppProductFamily,
    attribute: { readonly id: string; readonly name: string },
  ): void {
    this.confirmRemoval(
      {
        action: 'برداشتن ویژگی',
        message: `ویژگی «${attribute.name}» و مقادیر مجاز آن از خانواده «${family.name}» برداشته می‌شود. خود ویژگی و مقادیرش در سیستم می‌ماند.`,
        remove: () => this.familiesGateway.removeAttribute(family.id, attribute.id),
      },
      () => this.reload(),
    );
  }

  protected deleteFamily({ id, name }: AppProductFamily): void {
    this.confirmRemoval(
      {
        action: 'حذف خانواده',
        message: `خانواده «${name}» با مقادیر مجاز آن حذف می‌شود. این کار قابل بازگشت نیست.`,
        remove: () => this.familiesGateway.delete(id),
      },
      () => void this.router.navigate(['/product-classification']),
    );
  }

  private confirmRemoval(data: DeleteDialogData, then: () => void): void {
    this.dialog
      .open<DeleteDialog, DeleteDialogData, boolean>(DeleteDialog, { data })
      .afterClosed()
      .subscribe((removed) => {
        if (removed) {
          then();
        }
      });
  }
}
