import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { form, FormField, hidden, required, submit, validate } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatIcon } from '@angular/material/icon';
import { MatRadioButton, MatRadioChange, MatRadioGroup } from '@angular/material/radio';
import { firstValueFrom } from 'rxjs';

import {
  CorrectionConfirmation,
  withCorrection,
} from '../../ui/correction-confirmation/correction-confirmation';

import { RegisterProductDto, UpdateProductDto } from '../../api/model';
import { AppProductFolder } from '../../core/products/product-folders-gateway';
import { AppProduct, ProductNaming, ProductsGateway } from '../../core/products/products-gateway';
import { changedTreeNodeCode, isTreeNodeCode } from '../../core/products/tree-node-code';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import {
  SearchableSelect,
  SearchableSelectOption,
} from '../../ui/searchable-select/searchable-select';
import { CODE_REFUSED, mapProductFormError, ProductFormModel } from './server-errors';
import { Icon } from '../../ui/icon/icon';
import { folderIdOf, folderOptions, folderValueOf } from './folder-options';
import { NAMING_CHOICES, nameFieldLabel, nameForNaming, productFullName } from './product-naming';

let nextDialogId = 0;

export type ProductFormDialogData = (
  | {
      readonly mode: 'create';
      /** «تعریف محصول مشابه» (issue #133): the product the new one starts as a copy of — its
       * naming, name and folder pre-filled (its MIs are its own: MI design). Unset, the form opens
       * empty. */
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
  /** The product tree's folders, for «پوشه». */
  readonly folders: readonly AppProductFolder[];
};

/** What the dialog closes with: the registered product in create mode (the page offers its MI
 * next), `true` after an edit, nothing when cancelled. */
export type ProductFormDialogResult = AppProduct | true | undefined;

/**
 * Registers or edits a product: its naming, name, folder and, on an edit, code (the product tree,
 * issue #141). The server gives a new product its code, and a product changing folder another one
 * (issue #148), so «کد» is there only for an edit that leaves the product in its folder.
 * A product has no composition of its own any more — its MIs carry one each (MI design). An edit of
 * a product in use (a rename, a naming change, a move) saves through `CorrectionConfirmation`: the
 * System Admin's correction, carried into every snapshot of the name.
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
    MatInput,
    MatLabel,
    MatRadioButton,
    MatRadioGroup,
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
      <!-- The API's refusals that belong to no single field, outside the scrolling content. -->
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
             folder it is filed in («ریشه» for none). Where the server assigns the code, a note
             says so instead — in a live region, since choosing a folder swaps the two. -->
        <div>
          <div class="placement">
            @if (!productForm.code().hidden()) {
              <mat-form-field appearance="outline" class="placement__code">
                <mat-label>کد</mat-label>
                <input matInput [formField]="productForm.code" autocomplete="off" />
                @if (productForm.code().touched() && productForm.code().errors().length) {
                  <mat-error>{{ productForm.code().errors()[0].message }}</mat-error>
                }
              </mat-form-field>
            }
            @if (offersFolder) {
              <app-searchable-select
                class="placement__folder"
                label="پوشه"
                [field]="productForm.folderId"
                [options]="folderOptions"
              />
            }
          </div>
          <div role="status">
            @if (productForm.code().hidden()) {
              <p class="placement__note">
                {{
                  data.mode === 'create'
                    ? 'کد محصول را سیستم هنگام ثبت تعیین می‌کند.'
                    : 'با جابه‌جایی محصول، سیستم کد آن را در پوشهٔ مقصد تعیین می‌کند.'
                }}
              </p>
            }
          </div>
        </div>

        <!-- What the save will store as the full name — the server computes it the same way. -->
        <div class="full-name">
          <label class="full-name__label" [for]="previewId">نام کامل محصول</label>
          <output class="full-name__value" [id]="previewId">{{ fullNamePreview() }}</output>
          @if (fullNamePreview() === '') {
            <span class="full-name__empty">نام کامل محصول هنوز خالی است.</span>
          }
        </div>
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
  private readonly correction = inject(CorrectionConfirmation);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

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

  /** What the form opens with: the product being edited, or the one a new product copies. */
  private readonly initial = this.data.mode === 'edit' ? this.data.product : this.data.source;

  /** Where the form opens: the edited product's folder, the folder «محصول جدید در اینجا» was
   * chosen on, or the copied product's — a similar product starts beside its source (R12). */
  private readonly initialFolderId =
    this.data.mode === 'edit'
      ? this.data.product.folderId
      : this.data.folderId !== undefined
        ? this.data.folderId
        : (this.data.source?.folderId ?? null);

  /** The form as it opened — what an edit is compared with to tell a move. */
  private readonly initialModel: ProductFormModel = {
    name: this.initial?.name ?? '',
    naming: this.initial?.naming ?? 'path',
    code: this.data.mode === 'edit' ? (this.data.product.code ?? '') : '',
    folderId: folderValueOf(this.initialFolderId),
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
    // Hidden, «کد» is not validated either: what was typed before changing the folder is dropped.
    hidden(
      path.code,
      ({ valueOf }) =>
        this.data.mode === 'create' || changesFolder(valueOf(path.folderId), this.initialModel),
    );
    validate(path.code, ({ value }) => {
      const code = changedTreeNodeCode(value(), this.initialModel.code);
      return code === undefined || isTreeNodeCode(code)
        ? undefined
        : { kind: 'treeNodeCode', message: CODE_REFUSED };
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
          // The System Admin corrects a product in use (issue #110): its name, naming or folder,
          // carried into every snapshot of it.
          const { id } = this.data.product;
          const changes = toUpdateProductDto(this.model(), this.initialModel);
          const returnFocusTo = this.host.nativeElement.querySelector('input');
          const outcome = await this.correction.save(
            (applyToRelatedRecords) =>
              this.productsGateway.update(
                id,
                applyToRelatedRecords ? withCorrection(changes, true) : changes,
              ),
            true,
            returnFocusTo,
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
    folderId: folderIdOf(model.folderId),
  };
}

/** Whether the «پوشه» picker's value names another folder than the product was opened in. */
function changesFolder(folderId: string, original: ProductFormModel): boolean {
  return folderIdOf(folderId) !== folderIdOf(original.folderId);
}

/** The PATCH body for an edit: its name and naming, then either its folder when it changed (a move,
 * `null` for the root — the destination assigns the code) or its code when that did. */
export function toUpdateProductDto(
  model: ProductFormModel,
  original: ProductFormModel,
): UpdateProductDto {
  const own = { name: model.name, naming: model.naming };
  if (changesFolder(model.folderId, original)) {
    return { ...own, folderId: folderIdOf(model.folderId) };
  }
  const code = changedTreeNodeCode(model.code, original.code);
  return code === undefined ? own : { ...own, code };
}
