import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChildren,
} from '@angular/core';
import {
  applyEach,
  form,
  FormField,
  pattern,
  required,
  submit,
  validate,
} from '@angular/forms/signals';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatIcon } from '@angular/material/icon';
import { MatRadioButton, MatRadioChange, MatRadioGroup } from '@angular/material/radio';
import { MatTooltip } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';

import {
  CorrectionConfirmation,
  withCorrection,
} from '../../ui/correction-confirmation/correction-confirmation';

import { ProductMaterialStandardWeightDto, RegisterProductDto } from '../../api/model';
import { AppComponent as AppComponentRecord } from '../../core/components/components-gateway';
import { AppMaterial } from '../../core/materials/materials-gateway';
import { AppProductFolder } from '../../core/products/product-folders-gateway';
import { AppProduct, ProductNaming, ProductsGateway } from '../../core/products/products-gateway';
import { StandardBomsGateway } from '../../core/standard-boms/standard-boms-gateway';
import {
  AddedMaterial,
  addedMaterials,
  removesNothing,
  toUpdateProductDto,
  withStandardWeights,
} from './composition-edit';
import {
  StandardWeightsDialog,
  StandardWeightsDialogData,
  StandardWeightsDialogResult,
} from './standard-weights-dialog';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import {
  SearchableSelect,
  SearchableSelectOption,
} from '../../ui/searchable-select/searchable-select';
import { mapProductFormError, ProductFormModel, validateProductComposition } from './server-errors';
import { Icon } from '../../ui/icon/icon';
import { toPersianDigits } from '../../core/i18n/persian-numerals';
import { CODE_WITHOUT_SLASH, folderIdOf, folderOptions, folderValueOf } from './folder-options';
import { NAMING_CHOICES, nameFieldLabel, nameForNaming, productFullName } from './product-naming';

let nextDialogId = 0;

type MoveDirection = 'up' | 'down';

export type ProductFormDialogData = (
  | {
      readonly mode: 'create';
      /** «تعریف محصول مشابه» (issue #133): the product the new one starts as a copy of — its
       * naming, name, code, folder and composition pre-filled. Unset, the form opens empty. */
      readonly source?: AppProduct;
      /** «محصول جدید در اینجا»: the folder the form opens in. Unset (or `null`), the root — or
       * the source's folder, for a copy. */
      readonly folderId?: string | null;
    }
  | {
      readonly mode: 'edit';
      readonly product: AppProduct;
      /** Whether «پوشه» is offered, so the edit may move the product (issue #137: the System Admin
       * alone). Unset, it is not — a product edited by anyone else never changes folder. */
      readonly canMove?: boolean;
    }
) & {
  /** The already-registered `Component`/`Material` master rows this dialog's pickers are built
   * from — fetched by whichever page opens it (`ProductsPage`), not by the dialog itself. */
  readonly components: readonly AppComponentRecord[];
  readonly materials: readonly AppMaterial[];
  /** The product tree's folders, for «پوشه». */
  readonly folders: readonly AppProductFolder[];
};

/** What the dialog closes with: the registered product in create mode (issue #128 offers its
 * standard BOM next), `true` after an edit, nothing when cancelled. */
export type ProductFormDialogResult = AppProduct | true | undefined;

/**
 * Registering or editing a product's composition never creates a new master `Component`/`Material`
 * row — the backend rejects a component/material name that doesn't already resolve to one, with a
 * 400 `component-not-registered`/`material-not-registered` problem (see
 * `backend/src/modules/products/CLAUDE.md`'s "The one place this module crosses another module's
 * boundary"). So every component/material row here is a searchable picker (`app-searchable-select`) populated from the
 * already-registered `components`/`materials` lists (`data.components`/`data.materials`) rather
 * than a free-text field — a name can only ever be one already known to the backend, though the
 * server-side check still applies at submit time, since that list is a snapshot taken when this
 * dialog opened (`mapProductFormError`'s `componentNotRegistered`/`materialNotRegistered` cases
 * handle a name that stopped being registered in the meantime). A newly added component row starts
 * with *no* material rows, and a newly opened "create" form starts with *no* component rows —
 * either would otherwise mask the two composition invariants this form enforces
 * (`validateProductComposition`).
 */
@Component({
  selector: 'app-product-form-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    RevealFormErrors,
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
    MatRadioButton,
    MatRadioGroup,
    MatTooltip,
    SearchableSelect,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      [heading]="data.mode === 'create' ? 'افزودن محصول' : 'ویرایش ' + data.product.fullName"
      subtitle="فیلدهای ستاره‌دار الزامی است."
    />

    <form
      [appRevealFormErrors]="productForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <!-- Unlike the flat components/materials dialogs, this root error is reactive (see
           validateProductComposition's use in the schema below), not only a submit-time server
           response — gated on touched() so it doesn't greet an empty "create" form on open.
           Deliberately OUTSIDE mat-dialog-content: that element scrolls (see the .scss comment),
           and addComponent()/addMaterial() focus their new row's field, which the browser scrolls
           into view — if the banner lived inside that scrolling region, growing the list past the
           point of invalidity would scroll the very error explaining why straight out of view. -->
      @if (productForm().touched() && productForm().errors().length) {
        <div class="form-error-slot">
          <app-error-banner [message]="productForm().errors()[0].message ?? ''" />
        </div>
      }

      <mat-dialog-content class="stack">
        <!-- Issue #141: how the full name is made. Path naming (the default) puts an optional
             closing phrase after the chosen folder's names; manual naming takes the name typed,
             whole. The one text field below is relabelled to match. -->
        <div class="naming">
          <span class="naming__label" [id]="namingLabelId">نحوه نام‌گذاری</span>
          <mat-radio-group
            class="naming__choices"
            [attr.aria-labelledby]="namingLabelId"
            [value]="model().naming"
            (change)="onNamingChange($event)"
          >
            @for (choice of namingChoices; track choice.value) {
              <mat-radio-button [value]="choice.value">{{ choice.label }}</mat-radio-button>
            }
          </mat-radio-group>
        </div>

        <mat-form-field appearance="outline">
          <mat-label>{{ nameLabel() }}</mat-label>
          <input matInput [formField]="productForm.name" autocomplete="off" />
          @if (model().naming === 'path') {
            <mat-hint>پس از نام پوشه‌ها می‌آید.</mat-hint>
          }
          @if (productForm.name().touched() && productForm.name().errors().length) {
            <mat-error>{{ productForm.name().errors()[0].message }}</mat-error>
          }
        </mat-form-field>

        <!-- The product's own place in the tree: its code, one segment of the full code, and the
             folder it is filed in («ریشه» for none). -->
        <div class="placement">
          <mat-form-field appearance="outline" class="placement__code">
            <mat-label>کد</mat-label>
            <input matInput [formField]="productForm.code" autocomplete="off" />
            @if (productForm.code().touched() && productForm.code().errors().length) {
              <mat-error>{{ productForm.code().errors()[0].message }}</mat-error>
            }
          </mat-form-field>
          @if (offersFolder) {
            <app-searchable-select
              class="placement__folder"
              label="پوشه"
              [field]="productForm.folderId"
              [options]="folderOptions"
            />
          }
        </div>

        <!-- What the save will store as the full name — the server computes it the same way. -->
        <div class="full-name">
          <label class="full-name__label" [for]="previewId">نام کامل محصول</label>
          <output class="full-name__value" [id]="previewId">{{ fullNamePreview() }}</output>
          @if (fullNamePreview() === '') {
            <span class="full-name__empty">نام کامل محصول هنوز خالی است.</span>
          }
        </div>

        <div class="components stack--tight">
          @for (component of productForm.components; track $index; let componentIndex = $index) {
            <fieldset class="component-row" role="group" aria-label="جز">
              <legend>جز</legend>

              <div class="component-row-head">
                <app-searchable-select
                  label="اسم جز"
                  [field]="component.name"
                  [options]="componentOptions"
                  (selected)="onComponentNameChange(componentIndex, $event)"
                  #componentNameSelect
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
                      [field]="material.name"
                      [options]="materialOptions"
                      (selected)="onMaterialNameChange(componentIndex, materialIndex, $event)"
                      #materialNameSelect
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
            هیچ جزی ثبت نشده است. برای افزودن جز به این محصول، ابتدا یک جز را از صفحهٔ «مدیریت اجزا»
            ثبت کنید.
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
        <button matButton="filled" type="submit" [disabled]="productForm().submitting()">
          <mat-icon appIcon="check" />
          ثبت محصول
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
  private readonly injector = inject(Injector);
  private readonly correction = inject(CorrectionConfirmation);
  private readonly standardBomsGateway = inject(StandardBomsGateway);
  private readonly dialog = inject(MatDialog);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * `mat-dialog-content` scrolls (`product-form-dialog.scss` caps it at `max-height: 32rem`), so a
   * row appended while the dialog already has content — an edit form pre-filled with an existing
   * component, or a second/third add in the same session — can render entirely below the visible
   * scroll position with nothing to carry the user's eye (or a screen reader) to it. Focusing the
   * new row's own picker both scrolls it into view (a focused element's default browser behaviour)
   * and opens it for interaction immediately, so every `addComponent`/`addMaterial` ends by
   * focusing the select it just created once Angular has rendered it (`afterNextRender`, since these
   * run from a click handler, outside the constructor's own injection context).
   *
   * A bare `#ref` on `app-searchable-select` resolves to the component instance, whose `focus()` is
   * its own public API for moving focus into its text box.
   */
  private readonly componentNameSelects = viewChildren<SearchableSelect>('componentNameSelect');
  private readonly materialNameSelects = viewChildren<SearchableSelect>('materialNameSelect');
  /** The rows' move buttons, in row order — where `moveComponent` puts focus back. */
  private readonly moveUpButtons = viewChildren<string, ElementRef<HTMLButtonElement>>(
    'moveUpButton',
    { read: ElementRef },
  );
  private readonly moveDownButtons = viewChildren<string, ElementRef<HTMLButtonElement>>(
    'moveDownButton',
    { read: ElementRef },
  );

  /** Pickers are searched by name, and the name is also what the backend resolves a row by. A
   * material is also findable by its code, though its option shows the name alone. */
  protected readonly componentOptions: readonly SearchableSelectOption[] = this.data.components.map(
    (component) => ({ value: component.name, label: component.name }),
  );
  protected readonly materialOptions: readonly SearchableSelectOption[] = this.data.materials.map(
    (material) => ({ value: material.name, label: material.name, searchTerms: [material.code] }),
  );

  /** Whether «پوشه» is on the form: always to register a product (into an existing folder), on an
   * edit only when it may move the product (issue #137). Hidden, the folder never changes, so the
   * edit sends none. */
  protected readonly offersFolder = this.data.mode === 'create' || this.data.canMove === true;

  /** «پوشه»'s options: «ریشه» and every folder by its full name. */
  protected readonly folderOptions: readonly SearchableSelectOption[] = folderOptions(
    this.data.folders,
  );

  protected readonly namingChoices = NAMING_CHOICES;
  private readonly idPrefix = `product-form-${nextDialogId++}`;
  protected readonly namingLabelId = `${this.idPrefix}-naming`;
  protected readonly previewId = `${this.idPrefix}-full-name`;
  private readonly foldersById = new Map(this.data.folders.map((folder) => [folder.id, folder]));

  /** What the form opens with: the product being edited, or the one a new product copies. Only the
   * edit's ids matter afterwards — a copy registers through `toRegisterProductDto`, which drops them. */
  private readonly initial = this.data.mode === 'edit' ? this.data.product : this.data.source;

  /** Where the form opens: the edited product's folder, the folder «محصول جدید در اینجا» was
   * chosen on, or the copied product's — a similar product starts beside its source (R12). */
  private readonly initialFolderId =
    this.data.mode === 'edit'
      ? this.data.product.folderId
      : this.data.folderId !== undefined
        ? this.data.folderId
        : (this.data.source?.folderId ?? null);

  /** The form as it opened — what an edit is compared with to tell a rename from a recomposition. */
  private readonly initialModel: ProductFormModel = {
    name: this.initial?.name ?? '',
    naming: this.initial?.naming ?? 'path',
    code: this.initial?.code ?? '',
    folderId: folderValueOf(this.initialFolderId),
    components: (this.initial?.components ?? []).map((component) => ({
      id: component.id,
      name: component.name,
      materials: component.materials.map((material) => ({ id: material.id, name: material.name })),
    })),
  };

  protected readonly model = signal<ProductFormModel>(this.initialModel);

  /** The folder chosen in «پوشه» — `undefined` at the root. */
  private readonly chosenFolder = computed(() => {
    const folderId = folderIdOf(this.model().folderId);
    return folderId === null ? undefined : this.foldersById.get(folderId);
  });

  protected readonly nameLabel = computed(() => nameFieldLabel(this.model().naming));

  /** «نام کامل محصول»: the full name a save will store. */
  protected readonly fullNamePreview = computed(() => {
    const { naming, name } = this.model();
    return productFullName(naming, name, this.chosenFolder());
  });

  protected readonly productForm = form(this.model, (path) => {
    // A manual name is the whole full name; a path-named product needs a closing phrase only at
    // the root, where there are no folder names to make one (issue #141).
    required(path.name, {
      message: 'نام کامل را وارد کنید.',
      when: ({ valueOf }) => valueOf(path.naming) === 'manual',
    });
    required(path.name, {
      message: 'در ریشه، عبارت تکمیلی را وارد کنید.',
      when: ({ valueOf }) =>
        valueOf(path.naming) === 'path' && folderIdOf(valueOf(path.folderId)) === null,
    });
    required(path.code, { message: 'کد را وارد کنید.' });
    pattern(path.code, CODE_WITHOUT_SLASH, { message: 'علامت «/» در کد مجاز نیست.' });
    validate(path, ({ value }) => validateProductComposition(value()));

    applyEach(path.components, (component) => {
      required(component.name, { message: 'یک جز را انتخاب کنید.' });

      applyEach(component.materials, (material) => {
        required(material.name, { message: 'یک مواد اولیه را انتخاب کنید.' });
      });
    });
  });

  /** Switches «نحوه نام‌گذاری», carrying the text over so the full name stays where it can
   * (`nameForNaming`). */
  protected onNamingChange(change: MatRadioChange<ProductNaming>): void {
    const next = change.value;
    this.model.update((m) =>
      m.naming === next
        ? m
        : { ...m, naming: next, name: nameForNaming(next, m.name, this.chosenFolder()) },
    );
  }

  protected addComponent(): void {
    this.model.update((m) => ({
      ...m,
      components: [...m.components, { name: '', materials: [] }],
    }));
    this.focusAfterRender(this.componentNameSelects, (selects) => selects.at(-1));
  }

  protected readonly lastComponentIndex = computed(() => this.model().components.length - 1);

  /** «انتقال هادی به بالا» — a row with no component chosen yet is named by its position. */
  protected moveLabel(index: number, direction: MoveDirection): string {
    const name = this.model().components[index]?.name || `جز ${toPersianDigits(String(index + 1))}`;
    return `انتقال ${name} ${direction === 'up' ? 'به بالا' : 'به پایین'}`;
  }

  /**
   * Swaps a component row with its neighbour, its materials (and ids) travelling with it — the
   * order on screen is the order the API stores (issue #122). Rows are tracked by position, so
   * focus would otherwise stay on the button that now belongs to the neighbour: it follows the
   * moved component instead, onto its other button once it has reached an end.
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
    const focusUp = (direction === 'up') !== reachedEnd;
    const buttons = focusUp ? this.moveUpButtons : this.moveDownButtons;
    afterNextRender(() => buttons()[target]?.nativeElement.focus(), { injector: this.injector });
  }

  protected removeComponent(index: number): void {
    this.model.update((m) => ({
      ...m,
      components: m.components.filter((_, i) => i !== index),
    }));
  }

  protected addMaterial(componentIndex: number): void {
    this.model.update((m) => ({
      ...m,
      components: m.components.map((component, i) =>
        i === componentIndex
          ? { ...component, materials: [...component.materials, { name: '' }] }
          : component,
      ),
    }));
    const flatIndex = this.flatMaterialIndex(componentIndex);
    this.focusAfterRender(this.materialNameSelects, (selects) => selects[flatIndex]);
  }

  /** Writes the picked component name onto that row — the picker's `(selected)` output, which
   * fires after it has already written the field itself. This is also the seam a spec drives
   * directly (see `product-form-dialog.spec.ts`). */
  protected onComponentNameChange(componentIndex: number, name: string): void {
    this.model.update((m) => ({
      ...m,
      components: m.components.map((component, i) =>
        i === componentIndex ? { ...component, name } : component,
      ),
    }));
  }

  /** Same idea as `onComponentNameChange`, one level down. */
  protected onMaterialNameChange(
    componentIndex: number,
    materialIndex: number,
    name: string,
  ): void {
    this.model.update((m) => ({
      ...m,
      components: m.components.map((component, i) =>
        i === componentIndex
          ? {
              ...component,
              materials: component.materials.map((material, mi) =>
                mi === materialIndex ? { ...material, name } : material,
              ),
            }
          : component,
      ),
    }));
  }

  /**
   * `materialNameSelects` is one flat, template-order list spanning every component's materials —
   * component 0's rows, then component 1's, and so on — since the markup nests one `@for` inside
   * another rather than giving each component its own child component to scope a query to. Recomputes
   * the just-added material's position in that flat list from the model, now that `addMaterial` has
   * already appended it.
   */
  private flatMaterialIndex(componentIndex: number): number {
    const components = this.model().components;
    const precedingMaterials = components
      .slice(0, componentIndex)
      .reduce((total, component) => total + component.materials.length, 0);
    return precedingMaterials + components[componentIndex].materials.length - 1;
  }

  /**
   * Runs after Angular has rendered the row just added to the model — a plain post-update call, not
   * an injection-context one, so `afterNextRender` needs the injector captured in the field above.
   */
  private focusAfterRender(
    selects: () => readonly SearchableSelect[],
    pick: (selects: readonly SearchableSelect[]) => SearchableSelect | undefined,
  ): void {
    afterNextRender(() => pick(selects())?.focus(), { injector: this.injector });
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

  protected onSubmit(): Promise<boolean> {
    return submit(this.productForm, async () => {
      try {
        if (this.data.mode === 'create') {
          const registered = await firstValueFrom(
            this.productsGateway.register(toRegisterProductDto(this.model())),
          );
          this.dialogRef.close(registered);
          return undefined;
        } else {
          // The System Admin corrects a product in use (issues #110, #136): its name, and its
          // composition by additions and replacements — never a removal, which stays refused. A
          // reorder alone is no change to refuse (issue #122) and rides along with a correction.
          const { id } = this.data.product;
          const changes = toUpdateProductDto(this.model(), this.initialModel);
          const returnFocusTo = this.host.nativeElement.querySelector('input');
          let weights: readonly ProductMaterialStandardWeightDto[][] = [];
          const outcome = await this.correction.save(
            (applyToRelatedRecords) =>
              this.productsGateway.update(
                id,
                applyToRelatedRecords
                  ? withCorrection(withStandardWeights(changes, weights), true)
                  : changes,
              ),
            removesNothing(this.model(), this.initialModel),
            returnFocusTo,
            {
              beforeConfirming: async () => {
                const asked = await this.askStandardWeights(addedMaterials(changes), returnFocusTo);
                weights = asked ?? [];
                return asked !== undefined;
              },
            },
          );
          if (outcome === 'declined') {
            return undefined;
          }
        }

        this.dialogRef.close(true);
        return undefined;
      } catch (error) {
        return mapProductFormError(error, this.productForm);
      }
    });
  }

  /**
   * The standard weights of the materials a correction adds, one per standard BOM of the product
   * (issue #136), from `StandardWeightsDialog` stacked over this one: `[]` when nothing is added
   * (or the product has no standard BOM), `undefined` when the System Admin declined.
   */
  private async askStandardWeights(
    materials: readonly AddedMaterial[],
    returnFocusTo: HTMLElement | null,
  ): Promise<StandardWeightsDialogResult> {
    if (materials.length === 0 || this.data.mode !== 'edit') {
      return [];
    }
    const standardBoms = await firstValueFrom(
      this.standardBomsGateway.listOfProduct(this.data.product.id),
    );
    if (standardBoms.length === 0) {
      return materials.map(() => []);
    }
    return firstValueFrom(
      this.dialog
        .open<StandardWeightsDialog, StandardWeightsDialogData, StandardWeightsDialogResult>(
          StandardWeightsDialog,
          {
            data: {
              standardBoms: standardBoms.map(({ id, miCode }) => ({ id, miCode })),
              materials,
            },
            ...(returnFocusTo ? { restoreFocus: returnFocusTo } : {}),
          },
        )
        .afterClosed(),
    );
  }
}

/**
 * Rebuilds a plain DTO from the form's model rather than sending `model()` itself — signal forms
 * tags each array item with its own bookkeeping identity, which `HttpTestingController` (and a
 * strict server) would otherwise see as extra, unrequested properties on the wire.
 */
function toRegisterProductDto(model: ProductFormModel): RegisterProductDto {
  return {
    name: model.name,
    naming: model.naming,
    code: model.code,
    folderId: folderIdOf(model.folderId),
    components: model.components.map((component) => ({
      name: component.name,
      materials: component.materials.map((material) => ({ name: material.name })),
    })),
  };
}
