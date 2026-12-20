import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { applyEach, form, FormField, required, submit, validate } from '@angular/forms/signals';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatTooltip } from '@angular/material/tooltip';
import { firstValueFrom, map } from 'rxjs';

import { StandardWeightDto } from '../../api/model';
import { AppComponent as AppComponentRecord } from '../../core/components/components-gateway';
import { positiveNumber } from '../../core/forms/positive-number';
import { toPersianDigits } from '../../core/i18n/persian-numerals';
import {
  AppManufacturingInstruction,
  ManufacturingInstructionsGateway,
} from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { AppMaterial } from '../../core/materials/materials-gateway';
import { AppProduct } from '../../core/products/products-gateway';
import { StandardBomsGateway } from '../../core/standard-boms/standard-boms-gateway';
import {
  CorrectionConfirmation,
  withCorrection,
} from '../../ui/correction-confirmation/correction-confirmation';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import {
  SearchableSelect,
  SearchableSelectOption,
} from '../../ui/searchable-select/searchable-select';
import {
  AddedLine,
  addedLines,
  CatalogNames,
  toRegisterMiDto,
  toUpdateMiDto,
  withStandardWeights,
} from './composition-edit';
import { correctionImpactSentence } from './correction-impact';
import { MiFormModel } from './mi-form-model';
import { productOptionLabel } from './product-option';
import {
  mapMiFormError,
  MI_CODE_REQUIRED,
  PRODUCT_REQUIRED,
  STANDARD_LENGTH_REFUSED,
  validateMiComposition,
} from './server-errors';
import {
  StandardWeightsDialog,
  StandardWeightsDialogData,
  StandardWeightsDialogResult,
} from './standard-weights-dialog';

type MoveDirection = 'up' | 'down';

export type MiFormDialogData = (
  | {
      readonly mode: 'create';
      /** «تعریف روش تولید (MI) مشابه»: the MI the new one starts as a copy of — product, MI code,
       * standard length and composition pre-filled. Unset, the form opens empty. */
      readonly source?: AppManufacturingInstruction;
      /** The product to register the MI for, fixed — the products page's offer right after
       * registering it. Unset, the visitor picks one. */
      readonly lockedProductId?: string;
    }
  | { readonly mode: 'edit'; readonly mi: AppManufacturingInstruction }
) & {
  /** The products to pick from, and the catalog the composition pickers are built from — fetched
   * by the page that opens the dialog. */
  readonly products: readonly AppProduct[];
  readonly components: readonly AppComponentRecord[];
  readonly materials: readonly AppMaterial[];
};

/** The registered MI in create mode (the page offers its standard BOM next), `true` after an edit.
 * A cancel is `''` from «انصراف» and the head's × (a bare `mat-dialog-close`) and `undefined` from
 * Escape and the backdrop. */
export type MiFormDialogResult = AppManufacturingInstruction | true | '' | undefined;

/**
 * Registers or edits an MI («روش تولید (MI)»): its product, MI code, standard length and ordered
 * composition — the composition editor that used to be the product form's (MI design). Every
 * component and material row is a picker over the registered catalog, holding its id. On an edit
 * every row keeps the id it opened with (`composition-edit.ts`), so the System Admin's correction
 * of an MI in use (issues #110, #136, #147) reads as kept, replaced, added and removed lines beside
 * a changed MI code, product or standard length; one that adds lines asks their standard weights per
 * standard BOM of the MI (`StandardWeightsDialog`) before the correction confirmation, which says
 * what the correction affects (`correctionImpactSentence`). Anyone else's edit of an MI in use is
 * the API's refusal, said in the dialog's alert.
 */
@Component({
  selector: 'app-mi-form-dialog',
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
    MatIcon,
    MatIconButton,
    MatInput,
    MatLabel,
    MatTooltip,
    RevealFormErrors,
    SearchableSelect,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      [heading]="
        data.mode === 'create'
          ? 'ثبت روش تولید (MI) جدید'
          : 'ویرایش روش تولید (MI) ' + data.mi.miCode
      "
      subtitle="فیلدهای ستاره‌دار الزامی است."
    />

    <form [appRevealFormErrors]="miForm" novalidate (submit)="onSubmit(); $event.preventDefault()">
      <!-- Outside the scrolling content, so focusing a new row never scrolls the error explaining
           why the form is invalid out of view. -->
      @if (miForm().touched() && miForm().errors().length) {
        <div class="form-error-slot">
          <app-error-banner [message]="miForm().errors()[0].message ?? ''" />
        </div>
      }

      <mat-dialog-content class="stack">
        @if (lockedProductName !== undefined) {
          <p class="locked-product"><strong>محصول:</strong> {{ lockedProductName }}</p>
        } @else {
          <app-searchable-select
            label="محصول"
            [field]="miForm.productId"
            [options]="productOptions"
          />
        }

        <div class="field-row">
          <mat-form-field appearance="outline">
            <mat-label>کد MI</mat-label>
            <input matInput [formField]="miForm.miCode" autocomplete="off" #miCodeInput />
            @if (miForm.miCode().touched() && miForm.miCode().errors().length) {
              <mat-error>{{ miForm.miCode().errors()[0].message }}</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>متراژ استاندارد</mat-label>
            <input matInput type="number" step="any" [formField]="miForm.standardLength" />
            @if (miForm.standardLength().touched() && miForm.standardLength().errors().length) {
              <mat-error>{{ miForm.standardLength().errors()[0].message }}</mat-error>
            }
          </mat-form-field>
        </div>

        <div class="components stack--tight">
          @for (component of miForm.components; track $index; let componentIndex = $index) {
            <fieldset class="component-row" role="group" aria-label="جز">
              <legend>جز</legend>

              <div class="component-row-head">
                <app-searchable-select
                  label="اسم جز"
                  [field]="component.componentId"
                  [options]="componentOptions"
                  #componentSelect
                />

                <!-- The order on screen is the order sent (issue #122); the row's materials move
                     with it. Each button is named by its component, so a row is told apart. -->
                <div class="component-row-order">
                  <button
                    matIconButton
                    class="icon-button--small"
                    type="button"
                    [attr.aria-label]="moveLabel(componentIndex, 'up')"
                    [matTooltip]="moveLabel(componentIndex, 'up')"
                    [disabled]="componentIndex === 0"
                    (click)="moveComponent(componentIndex, 'up')"
                    #moveUpButton
                  >
                    <mat-icon appIcon="move-up" />
                  </button>
                  <button
                    matIconButton
                    class="icon-button--small"
                    type="button"
                    [attr.aria-label]="moveLabel(componentIndex, 'down')"
                    [matTooltip]="moveLabel(componentIndex, 'down')"
                    [disabled]="componentIndex === lastComponentIndex()"
                    (click)="moveComponent(componentIndex, 'down')"
                    #moveDownButton
                  >
                    <mat-icon appIcon="move-down" />
                  </button>
                </div>
              </div>

              <div class="materials stack--tight">
                @for (material of component.materials; track $index; let materialIndex = $index) {
                  <fieldset class="material-row" role="group" aria-label="مواد اولیه">
                    <legend>مواد اولیه</legend>

                    <app-searchable-select
                      label="اسم مواد اولیه"
                      [field]="material.materialId"
                      [options]="materialOptions"
                      #materialSelect
                    />

                    <button
                      matButton
                      type="button"
                      (click)="removeMaterial(componentIndex, materialIndex)"
                    >
                      <mat-icon appIcon="delete" />
                      حذف مواد اولیه
                    </button>
                  </fieldset>
                }
              </div>

              <div class="component-row-actions">
                @if (data.materials.length === 0) {
                  <p>
                    هیچ مواد اولیه‌ای ثبت نشده است. برای افزودن مواد اولیه به این جز، ابتدا یک مورد
                    را از صفحهٔ «مدیریت مواد اولیه» ثبت کنید.
                  </p>
                } @else {
                  <button matButton type="button" (click)="addMaterial(componentIndex)">
                    <mat-icon appIcon="add" />
                    افزودن مواد اولیه
                  </button>
                }
                <button matButton type="button" (click)="removeComponent(componentIndex)">
                  <mat-icon appIcon="delete" />
                  حذف جز
                </button>
              </div>
            </fieldset>
          }
        </div>

        @if (data.components.length === 0) {
          <p>
            هیچ جزی ثبت نشده است. برای افزودن جز به این روش تولید، ابتدا یک جز را از صفحهٔ «مدیریت
            اجزا» ثبت کنید.
          </p>
        } @else {
          <button matButton type="button" (click)="addComponent()">
            <mat-icon appIcon="add" />افزودن جز
          </button>
        }
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="miForm().submitting()">
          <mat-icon appIcon="check" />
          ثبت روش تولید (MI)
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './mi-form-dialog.scss',
})
export class MiFormDialog {
  private readonly dialogRef = inject(MatDialogRef<MiFormDialog, MiFormDialogResult>);
  protected readonly data = inject<MiFormDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ManufacturingInstructionsGateway);
  private readonly standardBomsGateway = inject(StandardBomsGateway);
  private readonly correction = inject(CorrectionConfirmation);
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);

  /** A row appended below the visible scroll position is focused, which scrolls it into view. */
  private readonly componentSelects = viewChildren<SearchableSelect>('componentSelect');
  private readonly materialSelects = viewChildren<SearchableSelect>('materialSelect');
  /** Where focus returns from the dialogs stacked over this one. */
  private readonly miCodeInput = viewChild.required<ElementRef<HTMLInputElement>>('miCodeInput');
  private readonly moveUpButtons = viewChildren<string, ElementRef<HTMLButtonElement>>(
    'moveUpButton',
    { read: ElementRef },
  );
  private readonly moveDownButtons = viewChildren<string, ElementRef<HTMLButtonElement>>(
    'moveDownButton',
    { read: ElementRef },
  );

  private readonly names: CatalogNames = {
    components: new Map(this.data.components.map((component) => [component.id, component.name])),
    materials: new Map(this.data.materials.map((material) => [material.id, material.name])),
  };

  protected readonly productOptions: readonly SearchableSelectOption[] = this.data.products.map(
    (product) => ({
      value: product.id,
      label: productOptionLabel(product),
      chosenLabel: product.fullName,
    }),
  );
  protected readonly componentOptions: readonly SearchableSelectOption[] = this.data.components.map(
    (component) => ({ value: component.id, label: component.name }),
  );
  /** A material is findable by its code too, though its option shows the name alone. */
  protected readonly materialOptions: readonly SearchableSelectOption[] = this.data.materials.map(
    (material) => ({ value: material.id, label: material.name, searchTerms: [material.code] }),
  );

  private readonly lockedProductId =
    this.data.mode === 'create' ? this.data.lockedProductId : undefined;

  /** The product shown as text, when whoever opened the form fixed it — `undefined` otherwise. */
  protected readonly lockedProductName =
    this.lockedProductId === undefined
      ? undefined
      : (this.data.products.find((product) => product.id === this.lockedProductId)?.fullName ?? '');

  /** What the form opens with: the MI being edited, or the one a new MI copies. Only an edit keeps
   * the ids its rows opened with. */
  private readonly initialModel: MiFormModel = initialModelOf(this.data);

  private readonly model = signal<MiFormModel>(this.initialModel);

  protected readonly miForm = form(this.model, (path) => {
    required(path.productId, { message: PRODUCT_REQUIRED });
    required(path.miCode, { message: MI_CODE_REQUIRED });
    positiveNumber(path.standardLength, { message: STANDARD_LENGTH_REFUSED });
    validate(path, ({ value }) =>
      validateMiComposition(value(), (id) => this.names.components.get(id) ?? ''),
    );
    applyEach(path.components, (component) => {
      required(component.componentId, { message: 'یک جز را انتخاب کنید.' });
      applyEach(component.materials, (material) => {
        required(material.materialId, { message: 'یک مواد اولیه را انتخاب کنید.' });
      });
    });
  });

  protected readonly lastComponentIndex = computed(() => this.model().components.length - 1);

  /** «انتقال هادی به بالا» — a row with no component chosen yet is named by its position. */
  protected moveLabel(index: number, direction: MoveDirection): string {
    const componentId = this.model().components[index]?.componentId ?? '';
    const name =
      this.names.components.get(componentId) || `جز ${toPersianDigits(String(index + 1))}`;
    return `انتقال ${name} ${direction === 'up' ? 'به بالا' : 'به پایین'}`;
  }

  protected addComponent(): void {
    this.model.update((m) => ({
      ...m,
      components: [...m.components, { componentId: '', materials: [] }],
    }));
    this.focusAfterRender(() => this.componentSelects().at(-1));
  }

  protected removeComponent(index: number): void {
    this.model.update((m) => ({ ...m, components: m.components.filter((_, i) => i !== index) }));
  }

  /**
   * Swaps a component row with its neighbour, its materials travelling with it (issue #122). Rows
   * are tracked by position, so focus follows the moved component — onto its other button once it
   * has reached an end.
   */
  protected moveComponent(index: number, direction: MoveDirection): void {
    const target = direction === 'up' ? index - 1 : index + 1;
    const components = [...this.model().components];
    if (target < 0 || target >= components.length) {
      return;
    }
    [components[index], components[target]] = [components[target], components[index]];
    this.model.update((m) => ({ ...m, components }));

    const reachedEnd = direction === 'up' ? target === 0 : target === components.length - 1;
    const buttons = (direction === 'up') !== reachedEnd ? this.moveUpButtons : this.moveDownButtons;
    afterNextRender(() => buttons()[target]?.nativeElement.focus(), { injector: this.injector });
  }

  protected addMaterial(componentIndex: number): void {
    this.model.update((m) => ({
      ...m,
      components: m.components.map((component, i) =>
        i === componentIndex
          ? { ...component, materials: [...component.materials, { materialId: '' }] }
          : component,
      ),
    }));
    // The material pickers are one flat list across components, in template order.
    const components = this.model().components;
    const flatIndex =
      components
        .slice(0, componentIndex)
        .reduce((total, component) => total + component.materials.length, 0) +
      components[componentIndex].materials.length -
      1;
    this.focusAfterRender(() => this.materialSelects()[flatIndex]);
  }

  protected removeMaterial(componentIndex: number, materialIndex: number): void {
    this.model.update((m) => ({
      ...m,
      components: m.components.map((component, i) =>
        i === componentIndex
          ? { ...component, materials: component.materials.filter((_, mi) => mi !== materialIndex) }
          : component,
      ),
    }));
  }

  private focusAfterRender(pick: () => SearchableSelect | undefined): void {
    afterNextRender(() => pick()?.focus(), { injector: this.injector });
  }

  protected onSubmit(): Promise<boolean> {
    return submit(this.miForm, async () => {
      try {
        if (this.data.mode === 'create') {
          const registered = await firstValueFrom(
            this.gateway.register(toRegisterMiDto(this.model())),
          );
          this.dialogRef.close(registered);
          return undefined;
        }
        const { mi } = this.data;
        const changes = toUpdateMiDto(this.model(), this.initialModel);
        // A plain field: the product picker opens its list on focus, over «کد MI» and the error a
        // refused correction shows under it.
        const returnFocusTo = this.miCodeInput().nativeElement;
        let weights: readonly StandardWeightDto[] = [];
        const outcome = await this.correction.save(
          (applyToRelatedRecords) =>
            this.gateway.update(
              mi.id,
              applyToRelatedRecords
                ? withCorrection(withStandardWeights(changes, weights), true)
                : changes,
            ),
          // The System Admin may correct anything of an MI in use (issue #147): its MI code, its
          // product, and its composition — reordered, added to, replaced or removed from.
          true,
          returnFocusTo,
          {
            impact: () => this.gateway.dependents(mi.id).pipe(map(correctionImpactSentence)),
            beforeConfirming: async () => {
              const asked = await this.askStandardWeights(
                mi.id,
                addedLines(changes, this.initialModel, this.names),
                returnFocusTo,
              );
              weights = asked ?? [];
              return asked !== undefined;
            },
          },
        );
        if (outcome === 'declined') {
          return undefined;
        }
        this.dialogRef.close(true);
        return undefined;
      } catch (error) {
        return mapMiFormError(error, this.miForm);
      }
    });
  }

  /**
   * The standard weights of the lines a correction adds, one per standard BOM of the MI (issue
   * #136), from `StandardWeightsDialog` stacked over this one: `[]` when nothing is added or the MI
   * has no standard BOM, `undefined` when the System Admin declined.
   */
  private async askStandardWeights(
    miId: string,
    lines: readonly AddedLine[],
    returnFocusTo: HTMLElement | null,
  ): Promise<StandardWeightsDialogResult> {
    if (lines.length === 0) {
      return [];
    }
    const standardBoms = await firstValueFrom(this.standardBomsGateway.listOfMi(miId));
    if (standardBoms.length === 0) {
      return [];
    }
    return firstValueFrom(
      this.dialog
        .open<StandardWeightsDialog, StandardWeightsDialogData, StandardWeightsDialogResult>(
          StandardWeightsDialog,
          {
            data: {
              standardBoms: standardBoms.map(({ id, registeredAt }) => ({ id, registeredAt })),
              lines,
            },
            ...(returnFocusTo ? { restoreFocus: returnFocusTo } : {}),
          },
        )
        .afterClosed(),
    );
  }
}

/** The model a form opens with. An edit's rows remember the ids they opened with; a copy's do not —
 * it registers a new MI. */
function initialModelOf(data: MiFormDialogData): MiFormModel {
  const opened = data.mode === 'edit' ? data.mi : data.source;
  const keepIds = data.mode === 'edit';
  const lockedProductId = data.mode === 'create' ? data.lockedProductId : undefined;
  return {
    productId: lockedProductId ?? opened?.productId ?? '',
    miCode: opened?.miCode ?? '',
    // `NaN` is what an emptied number input reads back as: the field opens blank, not «0».
    standardLength: opened?.standardLength ?? Number.NaN,
    components: (opened?.components ?? []).map((component) => ({
      componentId: component.id,
      ...(keepIds ? { openedId: component.id } : {}),
      materials: component.materials.map((material) => ({
        materialId: material.id,
        ...(keepIds ? { openedId: material.id } : {}),
      })),
    })),
  };
}
