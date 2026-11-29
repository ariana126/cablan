import { d, Interaction, Task } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { LetTimePass } from '../common/clock';
import {
  freshComponentInProduct,
  NewComponentInProduct,
  rememberRegisteredProduct,
} from './product-details';
import { RegisterUnderlyingComponentsAndMaterials } from './products-form';
import { RegisterStandardBomForProductNamed } from './record-dependencies';

/**
 * product-tree.feature's carry-over rule (R16): products registered before the tree had codes or
 * folders, moved to the root with codes TMP-1, TMP-2, … in registration order. Neither state can be
 * reached through the public API any more, so both go through the test stack's own endpoints (the
 * plan's Contract): `POST testing/products/legacy-products` `{ name, components }` → 201 `{ id }`
 * creates a pre-tree product, and `POST testing/products/tree-backfill` → 204 runs the carry-over
 * migration's own SQL.
 */

const ONE_MINUTE = 60_000;

/** A product as it was before the tree: no code, no folder. A fresh composition, registered
 * first. Remembered by name, like any registered product. */
const RegisterLegacyProduct = (name: string): Task => {
  const components: NewComponentInProduct[] = [freshComponentInProduct()];
  return Task.where(
    d`#actor registers "${name}" as a product from before the product tree`,
    RegisterUnderlyingComponentsAndMaterials(components),
    Send.a(
      PostRequest.to('testing/products/legacy-products').with({
        name,
        components: components.map((component) => ({
          name: component.name,
          materials: component.materials.map((material) => ({
            name: material.name,
          })),
        })),
      }),
    ),
    Ensure.that(LastResponse.status(), equals(201)),
    Interaction.where(d`#actor remembers product "${name}"`, async (actor) => {
      const { id } = await actor.answer(LastResponse.body<{ id: string }>());
      rememberRegisteredProduct({ id, name });
    }),
  );
};

/** «اینکه پیش از درخت محصولات، محصول «X» و سپس محصول «Y» ثبت شده باشند» — a minute apart, so
 * their registration order is their creation time on the frozen clock. */
export const RegisterLegacyProducts = (names: string[]): Task =>
  Task.where(
    d`#actor registers products ${names}, in that order, before the product tree`,
    ...names.flatMap((name, index) =>
      index === 0
        ? [RegisterLegacyProduct(name)]
        : [LetTimePass(ONE_MINUTE), RegisterLegacyProduct(name)],
    ),
  );

/** «اینکه پیش از درخت محصولات، آنالیز استاندارد «…» برای محصول «…» ثبت شده باشد» */
export const RegisterLegacyStandardBom = (
  miCode: string,
  productName: string,
): Task =>
  Task.where(
    d`#actor registers standard BOM "${miCode}" for "${productName}" before the product tree`,
    RegisterLegacyProduct(productName),
    RegisterStandardBomForProductNamed(productName, miCode),
  );

/** «وقتی درخت محصولات راه اندازی می شود» — the carry-over runs. */
export const SetUpTheProductTree = (): Task =>
  Task.where(
    '#actor sets the product tree up',
    Send.a(PostRequest.to('testing/products/tree-backfill')),
    Ensure.that(LastResponse.status(), equals(204)),
  );
