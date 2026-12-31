import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  applyEach,
  disabled,
  form,
  FormField,
  hidden,
  required,
  RootFieldContext,
  validate,
} from '@angular/forms/signals';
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
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatRadioButton, MatRadioChange, MatRadioGroup } from '@angular/material/radio';
import { MatOption, MatSelect } from '@angular/material/select';
import { firstValueFrom, Observable, tap } from 'rxjs';

import { RegisterProductDto, UpdateProductDto } from '../../api/model';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { toLatinDigits } from '../../core/i18n/persian-numerals';
import {
  AppProductFamily,
  ProductFamiliesGateway,
} from '../../core/products/product-families-gateway';
import {
  automaticProductName,
  keptChoices,
  valuesAllowedIn,
} from '../../core/products/product-family-rules';
import { BranchClassification } from '../../core/products/product-list';
import { PATH_SEPARATOR } from '../../core/products/product-tree';
import { AppProduct, ProductNaming, ProductsGateway } from '../../core/products/products-gateway';
import { temporaryProductName, withoutStar } from '../../core/products/temporary-product-name';
import { TemporaryProductsGateway } from '../../core/products/temporary-products-gateway';
import { changedTreeNodeCode, isTreeNodeCode } from '../../core/products/tree-node-code';
import {
  CorrectionConfirmation,
  withCorrection,
} from '../../ui/correction-confirmation/correction-confirmation';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import {
  AttributeChoice,
  CODE_REFUSED,
  isOutdatedChoice,
  mapProductFormError,
  NAME_REQUIRED,
  ProductFormModel,
  RegistrationWay,
} from './server-errors';

let nextDialogId = 0;

export type ProductFormDialogData =
  | {
      readonly mode: 'create';
      /** «تعریف محصول مشابه» (issue #133): the product the new one starts as a copy of — its
       * family, values, naming and manual name (its MIs are its own: MI design). Unset, the form
       * opens empty. */
      readonly source?: AppProduct;
      /** What the branch the form is opened in already says of the product (issue #151). */
      readonly branch?: BranchClassification;
    }
  | { readonly mode: 'edit'; readonly product: AppProduct }
  /** «طبقه‌بندی محصول»: a product without a family gets one, keeping its id and its records. */
  | { readonly mode: 'classify'; readonly product: AppProduct };

/** What the dialog closes with: the registered product in create mode (the page offers its MI
 * next), `true` after an edit or a classification. A cancel is `''` from «انصراف» and the head's ×
 * (a bare `mat-dialog-close`) and `undefined` from Escape and the backdrop. */
export type ProductFormDialogResult = AppProduct | true | '' | undefined;

/** A value an attribute lost: refused by the branch itself, or gone with one before it that was. */
interface DroppedValue {
  readonly valueId: string;
  readonly name: string;
  readonly refused: boolean;
}

const NAMING_CHOICES: readonly { readonly value: ProductNaming; readonly label: string }[] = [
  { value: 'automatic', label: 'خودکار' },
  { value: 'manual', label: 'دستی' },
];

const REGISTRATION_WAYS: readonly { readonly value: RegistrationWay; readonly label: string }[] = [
  { value: 'classified', label: 'بر اساس خانواده و ویژگی‌ها' },
  { value: 'temporary', label: 'محصول موقت (بدون طبقه‌بندی)' },
];

/**
 * Registers, edits or classifies a product (issue #149). A new product is a family and one allowed
 * value for each of its attributes, asked in tree order: each select offers what the choices before
 * it allow (`product-family-rules.ts`), and the server files, names and codes the product by them.
 * Its full name is made automatically, previewed here, or typed whole (issue #141).
 *
 * While the System Admin has temporary registration switched on, a new product is first asked its way
 * (issue #152): a temporary one takes its full name alone, whatever became of the families.
 *
 * A registered product's family and values never change, so an edit shows them as facts and takes
 * the naming and the code; an unclassified product, which has neither, only its manual name and
 * code. To classify such a product asks what registering one by its family does, starting from
 * nothing: its old name is the one it is to lose.
 *
 * Both save through `CorrectionConfirmation`: for a product in use they are the System Admin's
 * correction, carried into every snapshot of it.
 */
@Component({
  selector: 'app-product-form-dialog',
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
    MatInput,
    MatLabel,
    MatOption,
    MatProgressBar,
    MatRadioButton,
    MatRadioGroup,
    MatSelect,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="heading" subtitle="فیلدهای ستاره‌دار الزامی است." />

    <form
      [appRevealFormErrors]="productForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <!-- The API's refusals that belong to no single field, outside the scrolling content. -->
      @if (productForm().touched() && productForm().errors().length) {
        <div class="form-error-slot">
          <app-error-banner [message]="productForm().errors()[0].message ?? ''" />
        </div>
      }

      <mat-dialog-content class="stack">
        @if (data.mode === 'edit') {
          @if (data.product.familyName; as family) {
            <dl class="facts">
              <div class="facts__item facts__item--wide">
                <dt>خانواده محصول</dt>
                <dd>{{ family }}</dd>
              </div>
              @for (attribute of data.product.attributes; track attribute.attributeId) {
                <div class="facts__item">
                  <dt>{{ attribute.attributeName }}</dt>
                  <dd>{{ attribute.valueName }}</dd>
                </div>
              }
            </dl>
            <p class="note">
              خانواده و ویژگی‌های محصول ثبت شده تغییر نمی‌کند؛ برای ترکیبی دیگر، «تعریف محصول مشابه»
              را به کار ببرید.
            </p>
          } @else {
            <p class="dialog-notice">
              <mat-icon appIcon="info" />
              <span
                >این محصول هنوز طبقه‌بندی نشده است. برای ثبت آن در یک خانواده، «طبقه‌بندی محصول» را
                در صفحهٔ آن به کار ببرید.</span
              >
            </p>
          }
        } @else {
          @if (temporaryAllowed.error()) {
            <!-- No alert: a refused save's own error is the one to be read and focused. -->
            <div class="unread">
              <p class="dialog-notice">
                <mat-icon appIcon="info" />
                <span>وضعیت ثبت محصول موقت بارگذاری نشد.</span>
              </p>
              <button matButton type="button" (click)="temporaryAllowed.reload()">
                <mat-icon appIcon="retry" />تلاش دوباره
              </button>
            </div>
          } @else if (temporaryAllowed.value()) {
            <div class="question">
              <span class="question__label" [id]="wayLabelId">روش ثبت</span>
              <mat-radio-group
                class="question__choices"
                [attr.aria-labelledby]="wayLabelId"
                [value]="model().way"
                (change)="onWayChange($event)"
              >
                @for (choice of ways; track choice.value) {
                  <mat-radio-button [value]="choice.value">{{ choice.label }}</mat-radio-button>
                }
              </mat-radio-group>
            </div>
          }

          @if (!temporary()) {
            @if (temporaryAllowed.status() === 'loading' || familiesResource.isLoading()) {
              <mat-progress-bar
                mode="indeterminate"
                aria-label="در حال بارگذاری خانواده‌های محصول"
              />
            } @else if (familiesResource.error()) {
              <app-error-banner
                message="خانواده‌های محصول بارگذاری نشد."
                retryLabel="تلاش دوباره"
                (retry)="familiesResource.reload()"
              />
            } @else if (families().length === 0) {
              <!-- With no select to put a refused save's reason under, it is said here. -->
              @if (productForm.familyId().touched()) {
                <app-error-banner [message]="noFamily" />
              } @else {
                <p class="dialog-notice">
                  <mat-icon appIcon="info" />
                  <span>{{ noFamily }}</span>
                </p>
              }
            } @else {
              <!-- Labels always float: one could lie over its empty select's centre on a phone. -->
              <mat-form-field appearance="outline" floatLabel="always">
                <mat-label>خانواده محصول</mat-label>
                <mat-select [formField]="productForm.familyId" (selectionChange)="onFamilyChange()">
                  @for (family of families(); track family.id) {
                    <mat-option [value]="family.id">{{ family.name }}</mat-option>
                  }
                </mat-select>
                @if (productForm.familyId().touched() && productForm.familyId().errors().length) {
                  <mat-error>{{ productForm.familyId().errors()[0].message }}</mat-error>
                }
              </mat-form-field>

              <!-- In tree order: each select offers what the ones before it allow. -->
              @for (choice of choices(); track choice.attributeId; let index = $index) {
                @let field = productForm.values[index].valueId;
                @let droppedId = idPrefix + '-dropped-' + choice.attributeId;
                <div class="choice">
                  <mat-form-field appearance="outline" floatLabel="always">
                    <mat-label>{{ choice.attributeName }}</mat-label>
                    <mat-select
                      [formField]="field"
                      [aria-describedby]="droppedId"
                      (selectionChange)="onValueChange()"
                    >
                      @for (option of choice.options; track option.valueId) {
                        <mat-option [value]="option.valueId">{{ option.name }}</mat-option>
                      }
                    </mat-select>
                    @if (!field().disabled() && choice.options.length === 0) {
                      <mat-hint>برای این انتخاب‌ها هنوز مقدار مجازی تعریف نشده است.</mat-hint>
                    }
                    @if (field().touched() && field().errors().length) {
                      <mat-error>{{ field().errors()[0].message }}</mat-error>
                    }
                  </mat-form-field>
                  <!-- Beside the field, not its hint: an error would hide that. Always there, so what
                     appears in it is announced. -->
                  <p class="choice__dropped" role="status" [id]="droppedId">
                    {{ droppedMessage(choice.attributeId) }}
                  </p>
                </div>
              }
            }
          }
        }

        @if (temporary()) {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>نام کامل</mat-label>
            <input matInput [formField]="productForm.temporaryName" autocomplete="off" />
            <mat-hint class="stored-name">{{ storedNameHint() }}</mat-hint>
            @if (
              productForm.temporaryName().touched() && productForm.temporaryName().errors().length
            ) {
              <mat-error>{{ productForm.temporaryName().errors()[0].message }}</mat-error>
            }
          </mat-form-field>
        } @else {
          <!-- An unclassified product has nothing to be named by, so its name is always manual. -->
          @if (!unclassified) {
            <div class="question">
              <span class="question__label" [id]="namingLabelId">نحوه نام‌گذاری</span>
              <mat-radio-group
                class="question__choices"
                [attr.aria-labelledby]="namingLabelId"
                [value]="model().naming"
                (change)="onNamingChange($event)"
              >
                @for (choice of namingChoices; track choice.value) {
                  <mat-radio-button [value]="choice.value">{{ choice.label }}</mat-radio-button>
                }
              </mat-radio-group>
            </div>
          }

          @if (model().naming === 'manual') {
            <mat-form-field appearance="outline">
              <mat-label>نام کامل</mat-label>
              <input matInput [formField]="productForm.name" autocomplete="off" />
              @if (productForm.name().touched() && productForm.name().errors().length) {
                <mat-error>{{ productForm.name().errors()[0].message }}</mat-error>
              }
            </mat-form-field>
          } @else {
            <!-- What the save will store as the full name — the server makes it the same way. -->
            <div class="full-name">
              <label class="full-name__label" [for]="previewId">نام کامل</label>
              <output class="full-name__value" [id]="previewId">{{ automaticName() }}</output>
              @if (automaticName() === '') {
                <span class="full-name__empty">از نام خانواده و مقادیر ساخته می‌شود.</span>
              }
            </div>
          }

          @if (!unclassified) {
            <div class="full-name">
              <label class="full-name__label" [for]="pathId">مسیر در درخت</label>
              <output class="full-name__value full-name__value--path" [id]="pathId">{{
                path()
              }}</output>
              @if (path() === '') {
                <span class="full-name__empty">از خانواده و مقادیر به دست می‌آید.</span>
              }
            </div>
          }
        }

        @if (data.mode === 'edit') {
          <mat-form-field appearance="outline">
            <mat-label>کد</mat-label>
            <input matInput [formField]="productForm.code" autocomplete="off" />
            @if (productForm.code().touched() && productForm.code().errors().length) {
              <mat-error>{{ productForm.code().errors()[0].message }}</mat-error>
            }
          </mat-form-field>
        } @else {
          <p class="note">
            @if (data.mode === 'classify') {
              محصول با همهٔ سوابقش به جای تازه‌اش در درخت می‌رود و کد آن را سیستم تعیین می‌کند.
            } @else if (temporary()) {
              محصول موقت بدون خانواده و ویژگی، با کد موقت، در ریشهٔ درخت ثبت می‌شود.
            } @else {
              کد و جای محصول در درخت را سیستم هنگام ثبت تعیین می‌کند.
            }
          </p>
        }
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="productForm().submitting()">
          <mat-icon appIcon="save" />ذخیره
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './product-form-dialog.scss',
})
export class ProductFormDialog {
  private readonly dialogRef = inject(MatDialogRef<ProductFormDialog, ProductFormDialogResult>);
  protected readonly data = inject<ProductFormDialogData>(MAT_DIALOG_DATA);
  private readonly productsGateway = inject(ProductsGateway);
  private readonly temporaryProductsGateway = inject(TemporaryProductsGateway);
  private readonly familiesGateway = inject(ProductFamiliesGateway);
  private readonly correction = inject(CorrectionConfirmation);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly heading = headingOf(this.data);
  protected readonly namingChoices = NAMING_CHOICES;
  protected readonly ways = REGISTRATION_WAYS;
  protected readonly noFamily =
    'هنوز خانواده محصولی تعریف نشده است. ابتدا در «طبقه‌بندی محصولات» یک خانواده تعریف کنید.';
  protected readonly idPrefix = `product-form-${nextDialogId++}`;
  protected readonly wayLabelId = `${this.idPrefix}-way`;
  protected readonly namingLabelId = `${this.idPrefix}-naming`;
  protected readonly previewId = `${this.idPrefix}-full-name`;
  protected readonly pathId = `${this.idPrefix}-path`;

  /** What the form opens with: the product being edited, or the one a new product copies. A
   * classification starts from nothing, since its product has neither family nor automatic name. */
  private readonly initial =
    this.data.mode === 'edit'
      ? this.data.product
      : this.data.mode === 'create'
        ? this.data.source
        : undefined;

  /** What a new product is already known to be: the source's classification, or the branch's. */
  private readonly classification =
    this.initial ?? (this.data.mode === 'create' ? this.data.branch : undefined);

  /** An edited product without a family. */
  protected readonly unclassified =
    this.data.mode === 'edit' && this.data.product.familyId === null;

  private readonly currentCode = this.data.mode === 'edit' ? this.data.product.code : null;

  protected readonly model = signal<ProductFormModel>({
    way: 'classified',
    familyId: this.classification?.familyId ?? '',
    values: (this.classification?.attributes ?? []).map(
      ({ attributeId, attributeName, valueId }) => ({
        attributeId,
        attributeName,
        valueId,
      }),
    ),
    naming: this.initial?.naming ?? 'automatic',
    name: this.initial?.name ?? '',
    // The star is added on saving.
    temporaryName: withoutStar(this.initial?.fullName ?? ''),
    code: this.currentCode ?? '',
  });

  /** Whether a temporary product may be registered now: read each time a new product's form opens. */
  protected readonly temporaryAllowed = rxResource({
    params: () => (this.data.mode === 'create' ? true : undefined),
    stream: () => this.temporaryProductsGateway.isRegistrationEnabled(),
    defaultValue: false,
  });

  protected readonly temporary = computed(() => this.model().way === 'temporary');

  /** What the save will store as the full name — the server makes it the same way. */
  protected readonly storedNameHint = computed(() => {
    const name = temporaryProductName(this.model().temporaryName);
    return name === '' ? 'یک ستاره به پایان نام اضافه می‌شود.' : `با نام «${name}» ثبت می‌شود.`;
  });

  /** An edit reads them too: to preview the name a manually named product would get. */
  protected readonly familiesResource = rxResource({
    stream: () =>
      this.familiesGateway.list().pipe(
        // A similar product opens with its source's choices, as far as they are still allowed.
        tap((families) => this.data.mode === 'create' && this.settleChoices(families)),
      ),
    defaultValue: [] as AppProductFamily[],
  });

  protected readonly families = computed(() =>
    this.familiesResource.hasValue() ? this.familiesResource.value() : [],
  );

  private readonly family = computed(() =>
    this.families().find(({ id }) => id === this.model().familyId),
  );

  private readonly chosen = computed(() => this.model().values.map(({ valueId }) => valueId));

  /** Each attribute with the values the choices before it allow. */
  protected readonly choices = computed(() => {
    const family = this.family();
    return family === undefined
      ? []
      : this.model().values.map(({ attributeId, attributeName }, index) => ({
          attributeId,
          attributeName,
          options: valuesAllowedIn(family, attributeId, this.chosen().slice(0, index)),
        }));
  });

  /** The automatic full name, as far as the values chosen make it. */
  protected readonly automaticName = computed(() => {
    const family = this.family();
    if (family !== undefined) {
      return automaticProductName(family, this.chosen());
    }
    return this.data.mode === 'edit' && this.data.product.naming === 'automatic'
      ? this.data.product.fullName
      : '';
  });

  /** The folders the product will be filed in, «…» for a value not chosen yet. */
  protected readonly path = computed(() => {
    const family = this.family();
    if (this.data.mode === 'edit') {
      const { familyName, attributes } = this.data.product;
      return [familyName, ...attributes.map(({ valueName }) => valueName)].join(PATH_SEPARATOR);
    }
    return family === undefined
      ? ''
      : [
          family.name,
          ...this.choices().map(
            ({ options }, index) =>
              options.find(({ valueId }) => valueId === this.chosen()[index])?.name ?? '…',
          ),
        ].join(PATH_SEPARATOR);
  });

  /** The value each attribute lost to a change of the choices before it, until it has one again. */
  private readonly dropped = signal<ReadonlyMap<string, DroppedValue>>(new Map());

  protected droppedMessage(attributeId: string): string {
    const dropped = this.dropped().get(attributeId);
    if (dropped === undefined) {
      return '';
    }
    return dropped.refused
      ? `مقدار «${dropped.name}» در این شاخه مجاز نیست و برداشته شد.`
      : `مقدار «${dropped.name}» هم برداشته شد، چون به انتخاب‌های پیش از آن بستگی دارد.`;
  }

  protected readonly productForm = form(this.model, (path) => {
    // Each way is judged by its own fields alone; the other's are kept.
    const isTemporary = ({ valueOf }: { valueOf: RootFieldContext<ProductFormModel>['valueOf'] }) =>
      valueOf(path.way) === 'temporary';
    hidden(path.familyId, isTemporary);
    hidden(path.values, isTemporary);
    hidden(path.temporaryName, (context) => !isTemporary(context));
    required(path.temporaryName, { message: NAME_REQUIRED });
    validate(path.temporaryName, ({ value }) =>
      value() !== '' && temporaryProductName(value()) === ''
        ? { kind: 'required', message: NAME_REQUIRED }
        : undefined,
    );
    required(path.familyId, {
      message: 'خانواده محصول را انتخاب کنید.',
      when: () => this.data.mode !== 'edit',
    });
    // One at a time: a later attribute opens once every one before it has a value.
    applyEach(path.values, (choice) => {
      disabled(choice.valueId, ({ valueOf }) => {
        const values = valueOf(path.values);
        const index = values.findIndex(
          ({ attributeId }) => attributeId === valueOf(choice.attributeId),
        );
        return values.slice(0, Math.max(index, 0)).some(({ valueId }) => valueId === '');
      });
      validate(choice.valueId, ({ value, valueOf }) =>
        value() === ''
          ? {
              kind: 'required',
              message: `مقدار «${valueOf(choice.attributeName)}» را انتخاب کنید.`,
            }
          : undefined,
      );
    });
    hidden(
      path.name,
      (context) => isTemporary(context) || context.valueOf(path.naming) !== 'manual',
    );
    required(path.name, { message: NAME_REQUIRED });
    validate(path.code, ({ value }) => {
      const code = changedTreeNodeCode(value(), this.currentCode);
      return code === undefined || isTreeNodeCode(code)
        ? undefined
        : { kind: 'treeNodeCode', message: CODE_REFUSED };
    });
  });

  protected onFamilyChange(): void {
    this.settleChoices(this.families());
  }

  protected onValueChange(): void {
    this.settleChoices(this.families());
  }

  /** The automatic name «نام کامل» was filled with: followed until the visitor types another. */
  private prefilledName: string | undefined;

  /** A choice the API no longer knows is made from families read before: reads them again and drops
   * it. Not through `reload()`, whose later model change would clear the refusal off the form. */
  private async refreshFamilies(): Promise<void> {
    try {
      const before = this.families();
      const families = await firstValueFrom(this.familiesGateway.list());
      this.familiesResource.set(families);
      this.settleChoices(families, before);
    } catch {
      // The refusal itself still shows; the choices stay as they were.
    }
  }

  /** Brings `values` to the chosen family's attributes, without the ones its branch allows no
   * more. A choice of another family is kept where both have the attribute and allow the value.
   * `before` is the last read, which alone still names a value no family has any more. */
  private settleChoices(
    families: readonly AppProductFamily[],
    before: readonly AppProductFamily[] = [],
  ): void {
    const model = this.model();
    const family = families.find(({ id }) => id === model.familyId);
    const current = new Map(model.values.map((choice) => [choice.attributeId, choice]));
    const asked = (family?.attributes ?? []).map(({ id }) => current.get(id)?.valueId ?? '');
    const kept = family === undefined ? [] : keptChoices(family, asked);
    this.noteDropped([...families, ...before], family, asked, kept);
    this.model.set({
      ...model,
      familyId: family?.id ?? '',
      values: (family?.attributes ?? []).map(({ id, name }, index): AttributeChoice => ({
        ...current.get(id),
        attributeId: id,
        attributeName: name,
        valueId: kept[index],
      })),
    });
    const { naming, name } = this.model();
    if (naming === 'manual' && name === this.prefilledName) {
      this.prefillName();
    }
  }

  /** Judged again at every change: a value is refused only while the choices before it are all made
   * and do not allow it, and a refusal they no longer make is taken back. */
  private noteDropped(
    families: readonly AppProductFamily[],
    family: AppProductFamily | undefined,
    asked: readonly string[],
    kept: readonly string[],
  ): void {
    const before = this.dropped();
    this.dropped.set(
      new Map(
        (family?.attributes ?? []).flatMap(({ id }, index) => {
          const valueId = asked[index];
          const value =
            valueId === ''
              ? before.get(id)
              : { valueId, name: this.valueName(families, valueId), refused: false };
          if (family === undefined || kept[index] !== '' || value === undefined) {
            return [];
          }
          const branch = kept.slice(0, index);
          const chosen = !branch.includes('');
          const allowed = valuesAllowedIn(family, id, branch).some(
            (option) => option.valueId === value.valueId,
          );
          return value.refused && chosen && allowed
            ? []
            : [[id, { ...value, refused: chosen && !allowed }] as const];
        }),
      ),
    );
  }

  private valueName(families: readonly AppProductFamily[], valueId: string): string {
    const known = families
      .flatMap(({ allowedValues }) => allowedValues.flatMap(({ values }) => values))
      .find((value) => value.valueId === valueId);
    return (
      known?.name ??
      this.classification?.attributes.find((value) => value.valueId === valueId)?.valueName ??
      valueId
    );
  }

  protected onWayChange({ value: way }: MatRadioChange<RegistrationWay>): void {
    this.model.update((model) => ({ ...model, way }));
  }

  /** Manual naming starts from the automatic name, unless a name was typed before. */
  protected onNamingChange({ value: naming }: MatRadioChange<ProductNaming>): void {
    const { name } = this.model();
    this.model.update((model) => ({ ...model, naming }));
    if (naming === 'manual' && (name === '' || name === this.prefilledName)) {
      this.prefillName();
    }
  }

  private prefillName(): void {
    const name = this.automaticName();
    this.prefilledName = name;
    this.model.update((model) => ({ ...model, name }));
  }

  private register(model: ProductFormModel): Observable<AppProduct> {
    return model.way === 'temporary'
      ? this.temporaryProductsGateway.register(model.temporaryName)
      : this.productsGateway.register(toClassificationDto(model));
  }

  /** What changes a product there already, with or without the System Admin's correction. */
  private change(
    { mode, product }: Exclude<ProductFormDialogData, { mode: 'create' }>,
    applyToRelatedRecords: boolean,
  ): Observable<unknown> {
    const model = this.model();
    return mode === 'classify'
      ? this.productsGateway.classify(
          product.id,
          withCorrection(toClassificationDto(model), applyToRelatedRecords),
        )
      : this.productsGateway.update(
          product.id,
          withCorrection(toUpdateProductDto(model, this.currentCode), applyToRelatedRecords),
        );
  }

  /** What a classification does to the name everything else shows, for its confirmation. A typed
   * name is said as the server stores it. */
  private renaming(product: AppProduct): string {
    const { naming, name } = this.model();
    const fullName = naming === 'manual' ? toLatinDigits(name.trim()) : this.automaticName();
    return `نام کامل محصول از «${product.fullName}» به «${fullName}» تغییر می‌کند.`;
  }

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.productForm, async () => {
      const data = this.data;
      try {
        if (data.mode === 'create') {
          this.dialogRef.close(await firstValueFrom(this.register(this.model())));
          return undefined;
        }
        // The System Admin corrects a product in use (issue #110): its name, naming or code,
        // carried into every snapshot of it.
        const outcome = await this.correction.save(
          (applyToRelatedRecords) => this.change(data, applyToRelatedRecords),
          true,
          this.host.nativeElement.querySelector<HTMLElement>('.question input, input'),
          data.mode === 'classify' ? { change: this.renaming(data.product) } : {},
        );
        if (outcome === 'saved') {
          this.dialogRef.close(true);
        }
        return undefined;
      } catch (error) {
        const outdated =
          data.mode === 'create'
            ? isOutdatedChoice(error)
            : data.mode === 'classify' && isOutdatedChoice(error, data.product.id);
        if (outdated) {
          await this.refreshFamilies();
        }
        return mapProductFormError(error, this.productForm, outdated ? 'choice' : 'product');
      }
    });
  }
}

function headingOf(data: ProductFormDialogData): string {
  switch (data.mode) {
    case 'create':
      return 'افزودن محصول';
    case 'edit':
      return `ویرایش ${data.product.fullName}`;
    case 'classify':
      return `طبقه‌بندی «${data.product.fullName}»`;
  }
}

/** How the product is named, with the typed name only where it is the whole full name. */
function namingOf({ naming, name }: ProductFormModel): Pick<UpdateProductDto, 'naming' | 'name'> {
  return naming === 'manual' ? { naming, name } : { naming };
}

/** What a registration and a classification both send: a plain body rather than the model's own
 * objects, which signal forms tags with its bookkeeping. */
function toClassificationDto(model: ProductFormModel): RegisterProductDto {
  return {
    familyId: model.familyId,
    values: model.values.map(({ attributeId, valueId }) => ({ attributeId, valueId })),
    ...namingOf(model),
  };
}

function toUpdateProductDto(model: ProductFormModel, currentCode: string | null): UpdateProductDto {
  const code = changedTreeNodeCode(model.code, currentCode);
  return code === undefined ? namingOf(model) : { ...namingOf(model), code };
}
