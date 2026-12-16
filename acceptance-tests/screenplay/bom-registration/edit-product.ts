import { Check, d, Task } from '@serenity-js/core';
import {
  and,
  containAtLeastOneItemThat,
  Ensure,
  equals,
  isGreaterThan,
  property,
} from '@serenity-js/assertions';
import { LastResponse, PatchRequest, Send } from '@serenity-js/rest';
import { Click, Enter } from '@serenity-js/web';
import { ProductsPage } from '../ui/products-page';
import {
  OpenEditProductForm,
  WaitForTheProductFormToBeAnswered,
} from './products-form';
import { EnsureTheProductIsListed } from './product-list';
import { NewProductDetails, theLastRegisteredProduct } from './product-details';
import { TheProductList, ViewProductList } from './view-product-list';

const editRequestBody = (changes: Partial<NewProductDetails>) => {
  const body: Record<string, unknown> = {};
  if (changes.name !== undefined) body.name = changes.name;
  return body;
};

export const EditProduct = {
  /**
   * Edits a product's name through the real "edit product" form — the UI door this feature's
   * top-level "ویرایش می کند" scenario drives. Locates the form by the product's *current* name,
   * since that's what the list still shows until the edit succeeds. The product is manually named, or
   * the form has no name field to change. Mirrors
   * `screenplay/bom-registration/edit-component.ts#EditComponent.using`.
   */
  using: (currentName: string, changes: Partial<NewProductDetails>): Task =>
    Task.where(
      d`#actor edits the product "${currentName}"`,
      OpenEditProductForm(currentName),
      ...(changes.name !== undefined
        ? [Enter.theValue(changes.name).into(ProductsPage.nameField())]
        : []),
      Click.on(ProductsPage.submitButton()),
      WaitForTheProductFormToBeAnswered(),
    ),

  /**
   * The API door — used for the access-denied "تلاش می کند" rule. Only the changes are sent: a
   * product's code stays as it is when `PATCH products/:id` names none.
   */
  viaApiUsing: (id: string, changes: Partial<NewProductDetails>): Task =>
    Task.where(
      d`#actor edits product ${id} (via API)`,
      Send.a(PatchRequest.to(`products/${id}`).with(editRequestBody(changes))),
    ),
};

/** Through the UI, assert what the visitor sees: the edited name in the list. */
export const EnsureProductWasEditedWith = (
  changes: Partial<NewProductDetails>,
): Task => {
  if (changes.name === undefined) {
    throw new Error(
      'EnsureProductWasEditedWith expects a "name" change — name is the only field this feature ' +
        'edits.',
    );
  }
  const newName = changes.name;
  return Task.where(
    d`#actor ensures the product was edited to "${newName}"`,
    EnsureTheProductIsListed(newName),
  );
};

/**
 * Door-agnostic on purpose, the same way
 * `screenplay/bom-registration/edit-component.ts#EnsureComponentWasNotEdited` is: this feature's
 * "محصول ویرایش نشده باشد" step follows an API-driven attempt (access-denied) as well as a
 * UI-driven one (deleting all components), so rather than reading `LastResponse` it re-queries the
 * system and checks the one fact that matters regardless of door — the product
 * `theLastRegisteredProduct()` names is still exactly as it was.
 *
 * As in the register equivalent, the re-query is skipped when `LastResponse` already reports an
 * error (> 399) — the access-denied rule's API-driven attempt.
 */
export const EnsureProductWasNotEdited = (): Task => {
  const target = theLastRegisteredProduct();
  return Task.where(
    d`#actor ensures "${target.name}" was not edited`,
    Check.whether(LastResponse.status(), isGreaterThan(399))
      .andIfSo()
      .otherwise(
        ViewProductList(),
        Ensure.that(
          TheProductList(),
          containAtLeastOneItemThat(
            and(
              property('id', equals(target.id)),
              property('fullName', equals(target.name)),
            ),
          ),
        ),
      ),
  );
};
