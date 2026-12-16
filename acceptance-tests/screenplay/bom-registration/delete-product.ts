import { d, Task } from '@serenity-js/core';
import { WaitUntil } from '../common/polling';
import { Ensure, isGreaterThan } from '@serenity-js/assertions';
import { DeleteRequest, LastResponse, Send } from '@serenity-js/rest';
import { Click } from '@serenity-js/web';
import { isGone } from '../common/is-gone';
import { ProductListPage } from '../ui/product-list-page';
import { ProductsPage } from '../ui/products-page';
import {
  OpenDeleteConfirmation,
  WaitForTheDeleteConfirmationToBeAnswered,
} from './products-form';
import { theLastRegisteredProduct } from './product-details';

export const DeleteProduct = {
  /**
   * Deletes a product through the real delete-confirmation dialog — the UI door this feature's
   * top-level "حذف می کند" scenario drives. Mirrors
   * `screenplay/bom-registration/delete-component.ts#DeleteComponent.using`.
   */
  using: (name: string): Task =>
    Task.where(
      d`#actor deletes the product "${name}"`,
      OpenDeleteConfirmation(name),
      Click.on(ProductsPage.confirmDeleteButton()),
      WaitForTheDeleteConfirmationToBeAnswered(),
    ),

  /** The API door — used for the access-denied "تلاش می کند" rule. */
  viaApiUsing: (id: string): Task =>
    Task.where(
      d`#actor deletes product ${id} (via API)`,
      Send.a(DeleteRequest.to(`products/${id}`)),
    ),
};

/** Through the UI, assert what the visitor sees: the confirmation closed (a refusal would keep it open,
 * hiding the list from role locators), and the product is gone from the list, still searched for by
 * the name the deletion found it with. */
export const EnsureProductWasDeleted = (): Task => {
  const target = theLastRegisteredProduct();
  return Task.where(
    d`#actor ensures "${target.name}" was deleted`,
    WaitUntil(ProductsPage.confirmDeleteButton(), isGone()),
    WaitUntil(ProductListPage.product(target.name), isGone()),
  );
};

/**
 * The access-denied "تلاش می کند" rule is the only caller of this step, and its attempt always
 * goes through the API (`DeleteProduct.viaApiUsing`), so — unlike the register/edit equivalents —
 * `LastResponse` reliably reflects that attempt; no door-agnostic re-query needed. Mirrors
 * `screenplay/bom-registration/delete-component.ts#EnsureComponentWasNotDeleted`.
 */
export const EnsureProductWasNotDeleted = (): Task =>
  Task.where(
    '#actor ensures the product was not deleted',
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
  );
