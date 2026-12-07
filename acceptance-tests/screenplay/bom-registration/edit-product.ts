import { Check, d, Interaction, Task } from '@serenity-js/core';
import { WaitUntil } from '../common/polling';
import {
  and,
  containAtLeastOneItemThat,
  Ensure,
  equals,
  isGreaterThan,
  property,
} from '@serenity-js/assertions';
import { LastResponse, PatchRequest, Send } from '@serenity-js/rest';
import { Click, Enter, isVisible } from '@serenity-js/web';
import { ProductsPage } from '../ui/products-page';
import {
  OpenEditProductForm,
  WaitForTheProductFormToBeAnswered,
} from './products-form';
import { NewProductDetails, theLastRegisteredProduct } from './product-details';
import {
  ProductSummary,
  TheProductList,
  ViewProductList,
} from './view-product-list';
import { readAsTheSystemAdmin } from '../common/observer';

const editRequestBody = (changes: Partial<NewProductDetails>) => {
  const body: Record<string, unknown> = {};
  if (changes.name !== undefined) body.name = changes.name;
  return body;
};

export const EditProduct = {
  /**
   * Edits a product's name through the real "edit product" form — the UI door this feature's
   * top-level "ویرایش می کند" scenario drives. Locates the form by the product's *current* name,
   * since that's what the rendered list still shows until the edit succeeds. Mirrors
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
   * The API door — used for the access-denied "تلاش می کند" rule. `PATCH products/:id` requires
   * `code` since the product tree, so the product's current code is sent along (read as یاشار:
   * the refused roles may not read the products).
   */
  viaApiUsing: (id: string, changes: Partial<NewProductDetails>): Task =>
    Task.where(
      d`#actor edits product ${id} (via API)`,
      Interaction.where(
        d`#actor sends the changes to product ${id}`,
        async (actor) => {
          const code =
            changes.code ??
            (await readAsTheSystemAdmin<ProductSummary[]>('products')).find(
              (product) => product.id === id,
            )?.code;
          await Send.a(
            PatchRequest.to(`products/${id}`).with({
              ...editRequestBody(changes),
              code,
            }),
          ).performAs(actor);
        },
      ),
    ),
};

/** Through the UI, assert what the visitor sees: the edited name in the rendered list. */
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
    WaitUntil(ProductsPage.productNamed(newName), isVisible()),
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
              property('name', equals(target.name)),
            ),
          ),
        ),
      ),
  );
};
