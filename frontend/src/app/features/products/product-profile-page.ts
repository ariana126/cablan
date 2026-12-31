import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTab, MatTabGroup } from '@angular/material/tabs';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, from, map, Observable, of, switchMap } from 'rxjs';

import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import { canManageProducts } from '../../core/identity/permissions';
import {
  AppManufacturingInstruction,
  ManufacturingInstructionsGateway,
} from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { ProductFoldersGateway } from '../../core/products/product-folders-gateway';
import { folderNames } from '../../core/products/product-tree';
import { AppProduct, ProductsGateway } from '../../core/products/products-gateway';
import {
  AppStandardBom,
  StandardBomsGateway,
} from '../../core/standard-boms/standard-boms-gateway';
import { CopyId } from '../../ui/copy-id-button/copy-id';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { ProductActions } from './product-actions';
import { ProductCode } from './product-code';
import { ProductMis } from './product-mis';
import { ProductSpecifications } from './product-specifications';
import { ProductStandardBoms } from './product-standard-boms';

/** A product's MIs by code, and their standard BOMs in the same order, oldest first —
 * `undefined` when only those could not be read. */
interface ProductRecipes {
  readonly mis: readonly AppManufacturingInstruction[];
  readonly standardBoms: readonly AppStandardBom[] | undefined;
}

/**
 * `/products/:id`, «پرونده محصول» (issue #151): one product in full — what it is, its MIs and their
 * standard BOMs — and everything that can be done to it, through the dialogs its row and the MI and
 * standard-BOM pages use. Reading opens nothing over the page, so a form is only ever one deep.
 *
 * Every write re-reads the page, the open tab and panels staying as they are.
 */
@Component({
  selector: 'app-product-profile-page',
  imports: [
    EmptyState,
    ErrorBanner,
    Icon,
    MatButton,
    MatDivider,
    MatIcon,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    MatProgressBar,
    MatTab,
    MatTabGroup,
    PageHeader,
    ProductCode,
    ProductMis,
    ProductSpecifications,
    ProductStandardBoms,
    RouterLink,
  ],
  providers: [ProductActions],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <div>
        <a matButton routerLink="/products"> <mat-icon appIcon="back" />بازگشت به فهرست محصولات </a>
        <app-page-header [heading]="product()?.fullName ?? 'پرونده محصول'">
          @if (product(); as product) {
            <app-product-code pageHeaderFact class="code" [code]="product.fullCode" />
          }
          @if (writable(); as product) {
            <button pageHeaderActions matButton="outlined" type="button" (click)="similar(product)">
              <mat-icon appIcon="duplicate" />تعریف محصول مشابه
            </button>
          }
          @if (classifiable(); as product) {
            <button
              pageHeaderActions
              matButton="outlined"
              type="button"
              (click)="classify(product)"
            >
              <mat-icon appIcon="edit" />طبقه‌بندی محصول
            </button>
          }
          @if (writable(); as product) {
            <button
              #editButton
              pageHeaderActions
              matButton="filled"
              type="button"
              (click)="edit(product)"
            >
              <mat-icon appIcon="edit" />ویرایش
            </button>
          }
          @if (product()) {
            <button
              pageHeaderActions
              matButton
              type="button"
              [matMenuTriggerFor]="moreMenu"
              (click)="menuTrigger = $any($event.currentTarget)"
            >
              <mat-icon appIcon="more" />عملیات بیشتر
            </button>
          }
        </app-page-header>
      </div>

      <mat-menu #moreMenu="matMenu">
        <button mat-menu-item type="button" (click)="copyId.copy(id())">
          <mat-icon appIcon="document" /><span>کپی شناسه</span>
        </button>
        @if (writable(); as product) {
          <mat-divider />
          <button mat-menu-item class="menu-item--danger" type="button" (click)="delete(product)">
            <mat-icon appIcon="delete" /><span>حذف</span>
          </button>
        }
      </mat-menu>

      @if (forbidden()) {
        <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
      } @else if (failed()) {
        <app-error-banner
          message="پرونده محصول بارگذاری نشد."
          retryLabel="تلاش دوباره"
          (retry)="reload()"
        />
      } @else if (firstLoad()) {
        <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری پرونده محصول" />
      } @else if (product(); as product) {
        <mat-tab-group
          class="tabs"
          mat-stretch-tabs="false"
          animationDuration="0ms"
          [selectedIndex]="tab()"
          (selectedIndexChange)="tab.set($event)"
        >
          <mat-tab label="مشخصات محصول">
            <div class="tab">
              <app-product-specifications [product]="product" [path]="path()" />
            </div>
          </mat-tab>
          <mat-tab [label]="withCount('روش‌های تولید (MI)', recipes()?.mis)">
            <div class="tab">
              @if (recipes(); as recipes) {
                <app-product-mis
                  [product]="product"
                  [products]="products()"
                  [mis]="recipes.mis"
                  [standardBoms]="recipes.standardBoms"
                  (changed)="reload()"
                />
              } @else {
                <app-error-banner
                  message="روش‌های تولید بارگذاری نشد."
                  retryLabel="تلاش دوباره"
                  (retry)="reload()"
                />
              }
            </div>
          </mat-tab>
          <mat-tab [label]="withCount('آنالیزهای استاندارد', recipes()?.standardBoms)">
            <div class="tab">
              @if (recipes()?.standardBoms; as standardBoms) {
                <app-product-standard-boms
                  [mis]="recipes()?.mis ?? []"
                  [standardBoms]="standardBoms"
                  (changed)="reload()"
                />
              } @else {
                <app-error-banner
                  message="آنالیزهای استاندارد بارگذاری نشد."
                  retryLabel="تلاش دوباره"
                  (retry)="reload()"
                />
              }
            </div>
          </mat-tab>
        </mat-tab-group>
      } @else {
        <app-empty-state message="این محصول پیدا نشد." />
      }
    </div>
  `,
  styleUrl: './product-profile-page.scss',
})
export class ProductProfilePage {
  private readonly productsGateway = inject(ProductsGateway);
  private readonly foldersGateway = inject(ProductFoldersGateway);
  private readonly misGateway = inject(ManufacturingInstructionsGateway);
  private readonly standardBomsGateway = inject(StandardBomsGateway);
  private readonly currentUser = inject(CurrentUserStore);
  private readonly actions = inject(ProductActions);
  private readonly router = inject(Router);
  protected readonly copyId = inject(CopyId);

  /** The route's `:id`. */
  readonly id = input.required<string>();

  // Read again for another product: going on to a similar one keeps this component.
  private readonly productsResource = rxResource({
    params: () => this.id(),
    stream: () => this.productsGateway.list(),
  });
  private readonly foldersResource = rxResource({
    params: () => this.id(),
    stream: () => this.foldersGateway.list(),
  });
  private readonly recipesResource = rxResource({
    params: () => this.id(),
    stream: ({ params: id }) => this.readRecipes(id),
  });

  private readonly resources = [this.productsResource, this.foldersResource, this.recipesResource];
  /** Not a re-read after a write, which keeps the page on screen. */
  protected readonly firstLoad = computed(() =>
    this.resources.some((resource) => resource.status() === 'loading'),
  );
  protected readonly failed = computed(
    () => !!this.productsResource.error() || !!this.foldersResource.error(),
  );
  protected readonly forbidden = computed(() =>
    [this.productsResource.error(), this.foldersResource.error()].some(
      (error) => error instanceof HttpErrorResponse && error.status === 403,
    ),
  );

  protected readonly products = computed<readonly AppProduct[]>(() =>
    this.productsResource.hasValue() ? this.productsResource.value() : [],
  );
  protected readonly product = computed(() => this.products().find(({ id }) => id === this.id()));
  /** The product, for a role that may write it. */
  protected readonly writable = computed(() =>
    canManageProducts(this.currentUser.role()) ? this.product() : undefined,
  );
  /** The same, while it has no family: a product is given one once. */
  protected readonly classifiable = computed(() => {
    const product = this.writable();
    return product?.familyId === null ? product : undefined;
  });
  protected readonly path = computed(() =>
    folderNames(
      this.foldersResource.hasValue() ? this.foldersResource.value() : [],
      this.product()?.folderId ?? null,
    ),
  );
  /** `undefined` when the MIs could not be read — never "none". */
  protected readonly recipes = computed(() =>
    this.recipesResource.hasValue() ? this.recipesResource.value() : undefined,
  );

  protected readonly tab = linkedSignal({ source: this.id, computation: () => 0 });

  private readonly editButton = viewChild('editButton', { read: ElementRef<HTMLElement> });

  /** Kept from the click: the menu item is gone by the time a dialog it opened closes. */
  protected menuTrigger: HTMLElement | undefined;

  protected withCount(label: string, records: readonly unknown[] | null | undefined): string {
    return !records ? label : `${label} ${formatPersianNumber(records.length)}`;
  }

  private readRecipes(productId: string): Observable<ProductRecipes> {
    return this.misGateway.list(productId).pipe(
      map((mis) =>
        [...mis].sort((a, b) => a.miCode.localeCompare(b.miCode, 'en', { numeric: true })),
      ),
      switchMap((mis) =>
        this.readStandardBoms(mis).pipe(map((standardBoms) => ({ mis, standardBoms }))),
      ),
    );
  }

  /** A failure here leaves the MIs, which were read, on the page. */
  private readStandardBoms(
    mis: readonly AppManufacturingInstruction[],
  ): Observable<AppStandardBom[] | undefined> {
    if (mis.length === 0) {
      return of([]);
    }
    return forkJoin(mis.map(({ id }) => this.standardBomsGateway.listOfMi(id))).pipe(
      map((lists) =>
        lists.flatMap((standardBoms) =>
          [...standardBoms].sort((a, b) => a.registeredAt.localeCompare(b.registeredAt)),
        ),
      ),
      catchError(() => of(undefined)),
    );
  }

  protected reload(): void {
    for (const resource of this.resources) {
      resource.reload();
    }
  }

  protected edit(product: AppProduct): void {
    this.actions.edit(product).subscribe(() => this.reload());
  }

  protected classify(product: AppProduct): void {
    this.actions.classify(product).subscribe(() => {
      this.reload();
      // Its own button goes with the star.
      this.editButton()?.nativeElement.focus();
    });
  }

  /** On to the new product's page first: the navigation moves focus, which would take it out of the
   * offer. */
  protected similar(source: AppProduct): void {
    this.actions
      .register({ source })
      .pipe(
        switchMap((registered) =>
          from(this.router.navigate(['/products', registered.id])).pipe(map(() => registered)),
        ),
        switchMap((registered) => this.actions.offerMi(registered, () => this.reload())),
      )
      .subscribe(() => this.reload());
  }

  protected delete(product: AppProduct): void {
    this.actions
      .delete(product, this.menuTrigger)
      .subscribe(() => void this.router.navigate(['/products']));
  }
}
