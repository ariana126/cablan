import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form, FormField, required } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatPaginator, MatPaginatorIntl } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatOption, MatSelect, MatSelectChange } from '@angular/material/select';
import { firstValueFrom, map } from 'rxjs';

import { AllowedValueDto } from '../../api/model';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';
import { matchesSearch } from '../../core/i18n/search-normalizer';
import { PersianPaginatorIntl } from '../../core/material/persian-paginator-intl';
import { AppProductAttribute } from '../../core/products/product-attributes-gateway';
import {
  AppProductFamily,
  FamilyAttributeAddition,
  ProductFamiliesGateway,
} from '../../core/products/product-families-gateway';
import { AppProduct, ProductsGateway } from '../../core/products/products-gateway';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { TableSearch } from '../../ui/table-search/table-search';
import { AllowedValueList } from './allowed-value-list';
import { ClassificationConfirmation } from './classification-confirmation';
import { classificationErrorMessage } from './server-errors';

export interface AddAttributeDialogData {
  readonly family: AppProductFamily;
  /** Every attribute there is; the family's own are left out. */
  readonly attributes: readonly AppProductAttribute[];
}

/** One select per product, up to this many at a time. */
const PRODUCTS_PER_PAGE = 50;

/** About as many characters as a floating label shows on a phone before it is cut with «…». */
const LONGEST_LABEL = 40;

interface AdditionModel {
  readonly attributeId: string;
  /** Its place in the tree as text, a select's value. */
  readonly position: string;
  readonly allowed: readonly AllowedValueDto[];
  readonly productValues: readonly { readonly productId: string; readonly valueId: string }[];
}

/**
 * Adds an attribute to a family: which, where in the tree, the values allowed for it, and — since a
 * product always has a value for every attribute — the value of each product the family already has.
 * The products' paths change, so the save is confirmed first. A product left without a value is the
 * server's to refuse, by name. Closes with `true` once saved.
 */
@Component({
  selector: 'app-add-attribute-dialog',
  imports: [
    AllowedValueList,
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
    MatLabel,
    MatOption,
    MatPaginator,
    MatProgressBar,
    MatSelect,
    RevealFormErrors,
    TableSearch,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: PersianPaginatorIntl }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="'افزودن ویژگی به ' + data.family.name" />

    <form
      [appRevealFormErrors]="additionForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        @if (additionForm().errors().length) {
          <app-error-banner [message]="additionForm().errors()[0].message ?? ''" />
        }
        @if (available.length === 0) {
          <p class="dialog-notice">
            <mat-icon appIcon="info" />
            <span
              >همه ویژگی‌های تعریف شده در این خانواده هستند. ویژگی تازه را در صفحهٔ «طبقه‌بندی
              محصولات» تعریف کنید.</span
            >
          </p>
        }

        <mat-form-field appearance="outline">
          <mat-label>ویژگی</mat-label>
          <mat-select
            [formField]="additionForm.attributeId"
            (selectionChange)="onAttributeChange()"
          >
            @for (attribute of available; track attribute.id) {
              <mat-option [value]="attribute.id">{{ attribute.name }}</mat-option>
            }
          </mat-select>
          @if (additionForm.attributeId().touched() && additionForm.attributeId().errors().length) {
            <mat-error>{{ additionForm.attributeId().errors()[0].message }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>جایگاه در درخت</mat-label>
          <mat-select [formField]="additionForm.position">
            <mat-option value="0">ابتدا</mat-option>
            @for (attribute of data.family.attributes; track attribute.id; let index = $index) {
              <mat-option [value]="'' + (index + 1)">پس از {{ attribute.name }}</mat-option>
            }
          </mat-select>
          <mat-hint
            >در نام خودکار، این ویژگی آخر از همه می‌آید؛ ترتیب نام را جداگانه تغییر دهید.</mat-hint
          >
        </mat-form-field>

        @if (attribute(); as chosen) {
          <section class="part" aria-labelledby="add-attribute-values">
            <h3 id="add-attribute-values" class="part__heading">مقادیر مجاز در همه شاخه‌ها</h3>
            @if (chosen.values.length === 0) {
              <p class="part__note">برای این ویژگی هنوز مقداری تعریف نشده است.</p>
            } @else {
              <app-allowed-value-list
                [values]="chosen.values"
                [allowed]="allowed()"
                (allowedChange)="onAllowedChange($event)"
              />
            }
          </section>
        }

        @if (hasProducts()) {
          <section class="part" aria-labelledby="add-attribute-products">
            <h3 id="add-attribute-products" class="part__heading">مقدار هر محصول این خانواده</h3>
            @if (productsResource.isLoading()) {
              <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری محصولات خانواده" />
            } @else if (productsResource.error()) {
              <app-error-banner
                message="محصولات خانواده بارگذاری نشد."
                retryLabel="تلاش دوباره"
                (retry)="productsResource.reload()"
              />
            } @else if (allowedOptions().length === 0) {
              <p class="part__note">ابتدا مقادیر مجاز را انتخاب کنید.</p>
            } @else {
              @if (products().length > 1) {
                <mat-form-field appearance="outline" floatLabel="always">
                  <mat-label>یک مقدار برای همه محصولات</mat-label>
                  <mat-select [value]="null" (selectionChange)="giveToAll($event)">
                    @for (option of allowedOptions(); track option.id) {
                      <mat-option [value]="option.id">{{ option.name }}</mat-option>
                    }
                  </mat-select>
                  <mat-hint>سپس مقدار محصولات متفاوت را جداگانه تغییر دهید.</mat-hint>
                </mat-form-field>
              }
              @if (paged()) {
                <app-table-search label="جستجوی محصول" type="text" [(value)]="productSearch" />
              }
              <div class="products">
                @for (product of shownProducts(); track product.id) {
                  <!-- The label always floats: a name would lie over the empty select's centre. -->
                  <mat-form-field
                    appearance="outline"
                    floatLabel="always"
                    subscriptSizing="dynamic"
                  >
                    <mat-label>{{ product.fullName }}</mat-label>
                    <mat-select
                      [value]="valueOf().get(product.id) ?? null"
                      (valueChange)="give(product.id, $event)"
                    >
                      @for (option of allowedOptions(); track option.id) {
                        <mat-option [value]="option.id">{{ option.name }}</mat-option>
                      }
                    </mat-select>
                    @if (product.fullName.length > longestLabel) {
                      <mat-hint>{{ product.fullName }}</mat-hint>
                    }
                  </mat-form-field>
                } @empty {
                  <p class="part__note">محصولی با این جستجو یافت نشد.</p>
                }
              </div>
              @if (paged()) {
                <mat-paginator
                  [length]="foundProducts().length"
                  [pageIndex]="pageIndex()"
                  [pageSize]="pageSize"
                  hidePageSize
                  (page)="pageIndex.set($event.pageIndex)"
                />
              }
            }
          </section>
        }
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="additionForm().submitting()">
          <mat-icon appIcon="save" />ذخیره
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrls: ['./form-dialog.scss', './add-attribute-dialog.scss'],
})
export class AddAttributeDialog {
  private readonly dialogRef = inject(MatDialogRef<AddAttributeDialog, boolean>);
  protected readonly data = inject<AddAttributeDialogData>(MAT_DIALOG_DATA);
  private readonly families = inject(ProductFamiliesGateway);
  private readonly productsGateway = inject(ProductsGateway);
  private readonly confirmation = inject(ClassificationConfirmation);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly available = this.data.attributes.filter(
    ({ id }) => !this.data.family.attributes.some((own) => own.id === id),
  );

  /** Everything entered, the values and the products' too: a refusal is dropped off the form only
   * when its model changes. It opens last in the tree, where nothing already filed moves apart. */
  private readonly model = signal<AdditionModel>({
    attributeId: '',
    position: String(this.data.family.attributes.length),
    allowed: [],
    productValues: [],
  });

  protected readonly additionForm = form(this.model, (path) => {
    required(path.attributeId, { message: 'ویژگی را انتخاب کنید.' });
  });

  protected readonly attribute = computed(() =>
    this.available.find(({ id }) => id === this.model().attributeId),
  );

  protected readonly allowed = computed(() => this.model().allowed);
  protected readonly allowedOptions = computed(() => {
    const allowed = new Set(this.allowed().map(({ valueId }) => valueId));
    return (this.attribute()?.values ?? []).filter(({ id }) => allowed.has(id));
  });

  protected readonly productsResource = rxResource({
    params: () => (this.data.family.productCount > 0 ? this.data.family.id : undefined),
    stream: () => this.readProducts(),
    defaultValue: [] as AppProduct[],
  });
  protected readonly products = computed(() =>
    this.productsResource.hasValue() ? this.productsResource.value() : [],
  );

  /** The family had products when its page was read, or one was registered since. */
  protected readonly hasProducts = computed(
    () => this.data.family.productCount > 0 || this.products().length > 0,
  );

  protected readonly pageSize = PRODUCTS_PER_PAGE;
  protected readonly longestLabel = LONGEST_LABEL;
  protected readonly productSearch = signal('');
  /** Whether the family has more products than are shown at once. */
  protected readonly paged = computed(() => this.products().length > PRODUCTS_PER_PAGE);
  protected readonly foundProducts = computed(() =>
    this.products().filter(({ fullName }) => matchesSearch(fullName, this.productSearch())),
  );
  /** Back to the first page whenever what is found changes. */
  protected readonly pageIndex = linkedSignal({
    source: this.foundProducts,
    computation: () => 0,
  });
  protected readonly shownProducts = computed(() => {
    const start = this.pageIndex() * PRODUCTS_PER_PAGE;
    return this.foundProducts().slice(start, start + PRODUCTS_PER_PAGE);
  });

  /** The value given to each product, by product id. */
  protected readonly valueOf = computed(
    () => new Map(this.model().productValues.map(({ productId, valueId }) => [productId, valueId])),
  );

  protected onAttributeChange(): void {
    this.model.update((model) => ({ ...model, allowed: [], productValues: [] }));
  }

  /** A product can't keep a value that is allowed no more. */
  protected onAllowedChange(allowed: readonly AllowedValueDto[]): void {
    this.model.update((model) => ({
      ...model,
      allowed,
      productValues: model.productValues.filter((given) =>
        allowed.some(({ valueId }) => valueId === given.valueId),
      ),
    }));
  }

  protected give(productId: string, valueId: string | null): void {
    if (valueId !== null) {
      this.model.update((model) => ({
        ...model,
        productValues: [
          ...model.productValues.filter((given) => given.productId !== productId),
          { productId, valueId },
        ],
      }));
    }
  }

  /** Every product, the ones on other pages or left out by the search too. */
  protected giveToAll({ value: valueId, source }: MatSelectChange<string | null>): void {
    if (valueId === null) {
      return;
    }
    this.model.update((model) => ({
      ...model,
      productValues: this.products().map(({ id }) => ({ productId: id, valueId })),
    }));
    // Ready to be chosen again, after some products were given another value.
    source.value = null;
  }

  private readProducts() {
    return this.productsGateway
      .list()
      .pipe(map((products) => products.filter(({ familyId }) => familyId === this.data.family.id)));
  }

  /** The product left without a value may have been registered since they were read, and have no
   * select here. Not through `reload()`, which would put a progress bar in the selects' place. */
  private async refreshProducts(): Promise<void> {
    try {
      const products = await firstValueFrom(this.readProducts());
      this.productsResource.set(products);
      this.model.update((model) => ({
        ...model,
        productValues: model.productValues.filter(({ productId }) =>
          products.some(({ id }) => id === productId),
        ),
      }));
    } catch {
      // The refusal itself still shows, naming the products.
    }
  }

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.additionForm, async () => {
      const { attributeId, position, allowed, productValues } = this.model();
      const addition: FamilyAttributeAddition = {
        attributeId,
        position: Number(position),
        // Plain objects rather than the model's own, which signal forms may tag.
        values: allowed.map(({ valueId, showInName }) => ({ valueId, showInName })),
        productValues: productValues.map(({ productId, valueId }) => ({ productId, valueId })),
      };
      try {
        const result = await this.confirmation.save(
          (confirmed) => this.families.addAttribute(this.data.family.id, addition, confirmed),
          this.host.nativeElement.querySelector<HTMLElement>('mat-select'),
        );
        if (result.saved) {
          this.dialogRef.close(true);
        }
        return undefined;
      } catch (error) {
        if (toProblemDetails(error)?.type === PROBLEM.productFamilyAttributeValuesMissing) {
          await this.refreshProducts();
        }
        return [{ kind: 'server', message: classificationErrorMessage(error) }];
      }
    });
  }
}
