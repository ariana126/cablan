import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { EMPTY, filter, map, Observable, switchMap, tap } from 'rxjs';

import { ComponentsGateway } from '../../core/components/components-gateway';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import {
  canManageManufacturingInstructions,
  canManageStandardBoms,
} from '../../core/identity/permissions';
import { AppManufacturingInstruction } from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { MaterialsGateway } from '../../core/materials/materials-gateway';
import { AppProduct } from '../../core/products/products-gateway';
import { askOffer, MI_OFFER, registerMi } from '../manufacturing-instructions/mi-offers';
import { ConfirmDeleteProductDialog } from './confirm-delete-product-dialog';
import {
  ProductFormDialog,
  ProductFormDialogData,
  ProductFormDialogResult,
} from './product-form-dialog';
import { ProductListStore } from './product-list-store';

/**
 * What can be done to a product, the same from its row and from its own page: each opens its dialog,
 * which shows a refusal itself, and answers only once it was done. The product list is told what to
 * show; re-reading is the page's. Provided by each page, since the MI form's pickers are read with it.
 */
@Injectable()
export class ProductActions {
  private readonly dialog = inject(MatDialog);
  private readonly currentUser = inject(CurrentUserStore);
  private readonly list = inject(ProductListStore);
  private readonly componentsGateway = inject(ComponentsGateway);
  private readonly materialsGateway = inject(MaterialsGateway);

  private readonly managesMis = computed(() =>
    canManageManufacturingInstructions(this.currentUser.role()),
  );

  private readonly componentsResource = rxResource({
    params: () => (this.managesMis() ? true : undefined),
    stream: () => this.componentsGateway.list(),
    defaultValue: [],
  });
  private readonly materialsResource = rxResource({
    params: () => (this.managesMis() ? true : undefined),
    stream: () => this.materialsGateway.list(),
    defaultValue: [],
  });

  /** The registered components and materials the MI form picks from. */
  readonly catalog = computed(() => ({
    components: this.componentsResource.hasValue() ? this.componentsResource.value() : [],
    materials: this.materialsResource.hasValue() ? this.materialsResource.value() : [],
  }));
  readonly catalogLoading = computed(
    () => this.componentsResource.isLoading() || this.materialsResource.isLoading(),
  );

  /** Answers the registered product. `start` is what the form opens with. */
  register(
    start: Omit<Extract<ProductFormDialogData, { mode: 'create' }>, 'mode'>,
    restoreFocus?: HTMLElement,
  ): Observable<AppProduct> {
    return this.open({ mode: 'create', ...start }, restoreFocus).pipe(
      filter((result) => typeof result === 'object'),
      tap((registered) => this.list.reveal(registered)),
    );
  }

  edit(product: AppProduct, restoreFocus?: HTMLElement): Observable<void> {
    return this.open({ mode: 'edit', product }, restoreFocus).pipe(
      filter((result) => result === true),
      map(() => this.list.markEdited(product.id)),
    );
  }

  /** Gives a product without a family one, in place. */
  classify(product: AppProduct): Observable<void> {
    return this.open({ mode: 'classify', product }, undefined).pipe(
      filter((result) => result === true),
      map(() => this.list.markEdited(product.id)),
    );
  }

  delete(product: AppProduct, restoreFocus?: HTMLElement): Observable<void> {
    return this.dialog
      .open(ConfirmDeleteProductDialog, { data: { product }, restoreFocus })
      .afterClosed()
      .pipe(
        filter((deleted) => deleted === true),
        map(() => undefined),
      );
  }

  /** Offers a role that manages MIs to define the new product's right away (MI design), then its
   * standard BOM. Answers the MI once registered. */
  offerMi(
    product: AppProduct,
    onStandardBomSaved?: () => void,
  ): Observable<AppManufacturingInstruction> {
    if (!this.managesMis()) {
      return EMPTY;
    }
    return askOffer(this.dialog, MI_OFFER).pipe(
      filter((accepted) => accepted),
      switchMap(() =>
        registerMi(
          this.dialog,
          { mode: 'create', lockedProductId: product.id, products: [product], ...this.catalog() },
          canManageStandardBoms(this.currentUser.role()),
          undefined,
          onStandardBomSaved,
        ),
      ),
      filter((registered) => registered !== undefined),
    );
  }

  private open(
    data: ProductFormDialogData,
    restoreFocus: HTMLElement | undefined,
  ): Observable<ProductFormDialogResult> {
    return this.dialog
      .open<ProductFormDialog, ProductFormDialogData, ProductFormDialogResult>(ProductFormDialog, {
        data,
        ...(restoreFocus ? { restoreFocus } : {}),
      })
      .afterClosed();
  }
}
