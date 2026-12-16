import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { CurrentUserStore } from '../../core/identity/current-user-store';
import { canSwitchTemporaryProducts } from '../../core/identity/permissions';
import {
  AppAttributeValue,
  AppProductAttribute,
  ProductAttributesGateway,
} from '../../core/products/product-attributes-gateway';
import {
  AppProductFamily,
  ProductFamiliesGateway,
} from '../../core/products/product-families-gateway';
import { valueCoverage } from '../../core/products/product-family-rules';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { DeleteDialog, DeleteDialogData } from './delete-dialog';
import { FamilyFormDialog, FamilyFormDialogData } from './family-form-dialog';
import { newValueDialog, openNameDialog } from './name-dialogs';
import { TemporaryRegistrationSection } from './temporary-registration-section';

/**
 * `/product-classification`: what products are registered by (issue #149) — the families, each
 * opening its own page, and the attributes with their values, which every family shares. For the
 * System Admin and the Factory Manager. A family just defined opens at once: it has no allowed
 * values yet, so nothing can be registered in it. The System Admin also switches the registration of
 * temporary products here (issue #152), whatever the reads of the rest do.
 */
@Component({
  selector: 'app-product-classification-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    Icon,
    MatButton,
    MatIcon,
    MatIconButton,
    PageHeader,
    PersianNumberPipe,
    RouterLink,
    TemporaryRegistrationSection,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <app-page-header
        heading="طبقه‌بندی محصولات"
        description="هر محصول با یک خانواده و مقدار ویژگی‌های آن ثبت می‌شود؛ درخت و نام محصولات از همین‌جا ساخته می‌شود."
      >
        @if (ready()) {
          <button pageHeaderActions matButton="outlined" type="button" (click)="addAttribute()">
            <mat-icon appIcon="add" />ویژگی جدید
          </button>
        }
        @if (ready()) {
          <button pageHeaderActions matButton="filled" type="button" (click)="addFamily()">
            <mat-icon appIcon="add" />خانواده جدید
          </button>
        }
      </app-page-header>

      <!-- Above the lists: they grow as they load, and would move the switch from under a click. -->
      @if (switchesTemporaryProducts()) {
        <app-temporary-registration-section />
      }

      @if (forbidden()) {
        <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
      } @else if (failed()) {
        <app-error-banner
          message="طبقه‌بندی محصولات بارگذاری نشد."
          retryLabel="تلاش دوباره"
          (retry)="reload()"
        />
      } @else {
        <app-data-sheet
          heading="خانواده‌ها"
          [count]="ready() ? families().length : null"
          [loading]="familiesResource.isLoading()"
          loadingLabel="در حال بارگذاری خانواده‌ها"
        >
          @if (ready() && families().length === 0) {
            <app-empty-state
              message="هنوز خانواده‌ای تعریف نشده است."
              description="ابتدا ویژگی‌ها را تعریف کنید و سپس خانواده‌ای از آن‌ها بسازید."
            />
          } @else {
            <ul class="rows">
              @for (family of families(); track family.id) {
                <li class="row">
                  <div class="row__main">
                    <a class="row__name" [routerLink]="['families', family.id]">{{
                      family.name
                    }}</a>
                    <p class="row__meta">{{ family.levels }}</p>
                  </div>
                  @if (family.incomplete) {
                    <span class="row__warning">
                      <mat-icon class="icon--small" appIcon="alert" />مقادیر مجاز ناقص
                    </span>
                  }
                  <span class="row__count">{{ family.productCount | persianNumber }} محصول</span>
                </li>
              }
            </ul>
          }
        </app-data-sheet>

        <app-data-sheet
          heading="ویژگی‌ها"
          [count]="ready() ? attributes().length : null"
          [loading]="attributesResource.isLoading()"
          loadingLabel="در حال بارگذاری ویژگی‌ها"
        >
          @if (ready() && attributes().length === 0) {
            <app-empty-state
              message="هنوز ویژگی‌ای تعریف نشده است."
              description="مانند «جنس هادی» با مقادیر «مس» و «CCA»."
            />
          } @else {
            <ul class="rows">
              @for (attribute of attributes(); track attribute.id) {
                <li class="row row--attribute">
                  <div class="row__main">
                    <h3 class="row__name">{{ attribute.name }}</h3>
                    <p class="row__meta">{{ attribute.usedIn }}</p>
                  </div>
                  <div class="row__actions">
                    <button
                      matIconButton
                      class="icon-button--small"
                      type="button"
                      [attr.aria-label]="'تغییر نام ویژگی ' + attribute.name"
                      (click)="renameAttribute(attribute)"
                    >
                      <mat-icon appIcon="edit" />
                    </button>
                    <button
                      matIconButton
                      class="icon-button--small"
                      type="button"
                      [attr.aria-label]="'حذف ویژگی ' + attribute.name"
                      (click)="deleteAttribute(attribute)"
                    >
                      <mat-icon appIcon="delete" />
                    </button>
                  </div>
                  <ul class="values" [attr.aria-label]="'مقادیر ' + attribute.name">
                    @for (value of attribute.values; track value.id) {
                      <li class="value">
                        <span class="value__name">{{ value.name }}</span>
                        <button
                          matIconButton
                          class="icon-button--small"
                          type="button"
                          [attr.aria-label]="'تغییر نام مقدار ' + value.name"
                          (click)="renameValue(attribute, value)"
                        >
                          <mat-icon appIcon="edit" />
                        </button>
                        <button
                          matIconButton
                          class="icon-button--small"
                          type="button"
                          [attr.aria-label]="'حذف مقدار ' + value.name"
                          (click)="deleteValue(attribute, value)"
                        >
                          <mat-icon appIcon="delete" />
                        </button>
                      </li>
                    }
                    <li>
                      <button matButton type="button" (click)="addValue(attribute)">
                        <mat-icon appIcon="add" />مقدار جدید برای {{ attribute.name }}
                      </button>
                    </li>
                  </ul>
                </li>
              }
            </ul>
          }
        </app-data-sheet>
      }
    </div>
  `,
  styleUrl: './product-classification-page.scss',
})
export class ProductClassificationPage {
  private readonly familiesGateway = inject(ProductFamiliesGateway);
  private readonly attributesGateway = inject(ProductAttributesGateway);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly currentUser = inject(CurrentUserStore);

  protected readonly switchesTemporaryProducts = computed(() =>
    canSwitchTemporaryProducts(this.currentUser.role()),
  );

  protected readonly familiesResource = rxResource({
    stream: () => this.familiesGateway.list(),
    defaultValue: [] as AppProductFamily[],
  });
  protected readonly attributesResource = rxResource({
    stream: () => this.attributesGateway.list(),
    defaultValue: [] as AppProductAttribute[],
  });

  private readonly errors = computed(() =>
    [this.familiesResource.error(), this.attributesResource.error()].filter(
      (error) => error !== undefined,
    ),
  );
  protected readonly failed = computed(() => this.errors().length > 0);
  protected readonly forbidden = computed(() =>
    this.errors().some((error) => error instanceof HttpErrorResponse && error.status === 403),
  );
  /** Both lists are here — a reload keeps them on screen. */
  protected readonly ready = computed(
    () =>
      !this.failed() &&
      this.familiesResource.status() !== 'loading' &&
      this.attributesResource.status() !== 'loading',
  );

  private readonly readFamilies = computed(() =>
    this.familiesResource.hasValue() ? this.familiesResource.value() : [],
  );

  protected readonly families = computed(() =>
    this.readFamilies().map((family) => ({
      id: family.id,
      name: family.name,
      productCount: family.productCount,
      levels: family.attributes.map(({ name }) => name).join(' › '),
      incomplete: family.attributes.some(({ id }) => valueCoverage(family, id).kind !== 'complete'),
    })),
  );

  protected readonly attributes = computed(() =>
    (this.attributesResource.hasValue() ? this.attributesResource.value() : []).map((attribute) => {
      const families = this.readFamilies()
        .filter((family) => family.attributes.some(({ id }) => id === attribute.id))
        .map(({ name }) => name);
      return {
        ...attribute,
        usedIn: families.length > 0 ? `در ${families.join('، ')}` : 'در هیچ خانواده‌ای نیست',
      };
    }),
  );

  protected reload(): void {
    this.familiesResource.reload();
    this.attributesResource.reload();
  }

  protected addFamily(): void {
    const data: FamilyFormDialogData = { attributes: this.attributes() };
    this.dialog
      .open<FamilyFormDialog, FamilyFormDialogData, string>(FamilyFormDialog, { data })
      .afterClosed()
      .subscribe((id) => {
        if (id) {
          void this.router.navigate(['/product-classification/families', id]);
        }
      });
  }

  protected addAttribute(): void {
    this.reloadAfter(
      openNameDialog(this.dialog, {
        heading: 'ویژگی جدید',
        label: 'نام ویژگی',
        name: '',
        hint: 'مانند «جنس هادی». مقادیر آن را پس از ثبت اضافه کنید.',
        save: (name) => this.attributesGateway.register(name),
      }),
    );
  }

  protected renameAttribute({ id, name }: AppProductAttribute): void {
    this.reloadAfter(
      openNameDialog(this.dialog, {
        heading: `تغییر نام ویژگی ${name}`,
        label: 'نام ویژگی',
        name,
        hint: 'نام محصولات تغییر نمی‌کند؛ نام ویژگی در آن نیست.',
        save: (newName) => this.attributesGateway.rename(id, newName),
      }),
    );
  }

  protected deleteAttribute({ id, name }: AppProductAttribute): void {
    this.confirmDelete({
      action: 'حذف ویژگی',
      message: `ویژگی «${name}» با همه مقادیرش حذف می‌شود. این کار قابل بازگشت نیست.`,
      remove: () => this.attributesGateway.delete(id),
    });
  }

  protected addValue(attribute: AppProductAttribute): void {
    this.reloadAfter(newValueDialog(this.dialog, this.attributesGateway, attribute));
  }

  protected renameValue(attribute: AppProductAttribute, value: AppAttributeValue): void {
    this.reloadAfter(
      openNameDialog(this.dialog, {
        heading: `تغییر نام مقدار ${value.name}`,
        label: 'نام مقدار',
        name: value.name,
        hint: 'نام خودکار و مسیر محصولاتی که این مقدار را دارند هم تغییر می‌کند؛ پیش از آن تایید می‌گیریم.',
        save: (name, confirmed) =>
          this.attributesGateway.renameValue(attribute.id, value.id, name, confirmed),
      }),
    );
  }

  protected deleteValue(attribute: AppProductAttribute, value: AppAttributeValue): void {
    this.confirmDelete({
      action: 'حذف مقدار',
      message: `مقدار «${value.name}» از ویژگی «${attribute.name}» و از مقادیر مجاز همه خانواده‌ها حذف می‌شود. این کار قابل بازگشت نیست.`,
      remove: () => this.attributesGateway.deleteValue(attribute.id, value.id),
    });
  }

  private confirmDelete(data: DeleteDialogData): void {
    this.dialog
      .open<DeleteDialog, DeleteDialogData, boolean>(DeleteDialog, { data })
      .afterClosed()
      .subscribe((deleted) => {
        if (deleted) {
          this.reload();
        }
      });
  }

  private reloadAfter(saved: Observable<unknown>): void {
    saved.subscribe(() => this.reload());
  }
}
