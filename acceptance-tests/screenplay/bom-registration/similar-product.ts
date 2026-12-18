import { d, Interaction, Question, Task } from '@serenity-js/core';
import { Ensure, equals, includes, isPresent } from '@serenity-js/assertions';
import {
  Click,
  Enter,
  isSelected,
  isVisible,
  Text,
  Value,
} from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { readAsTheSystemAdmin } from '../common/observer';
import { taskDependingOn } from '../common/task-depending-on';
import { ProductsPage } from '../ui/products-page';
import {
  ChooseAttributeValue,
  ChooseProductNaming,
  WaitForTheProductFormToBeAnswered,
} from './products-form';
import { ChooseProductAction } from './product-list';
import { LocateProductsPage } from './products-page-visit';
import { theProductNamed } from './product-folder-records';
import { isTheProductNamed } from './product-path';
import { DeclineTheMiOffer } from './mi-offer';
import { OpenTheSimilarProductFormFromTheProfileOf } from './product-profile';
import {
  ProductSummary,
  TheProductList,
  ViewProductList,
} from './view-product-list';

/**
 * Issue #133 — «تعریف محصول مشابه»: a new, independent product registered from an existing one.
 * A product's menu item opens the ordinary new product form (`POST products` on save, followed by
 * issue #128's MI offer like any new product) with the source's family, values and naming already
 * chosen, and a manual source's name already typed.
 *
 * Every action here is the browser's; the source is noted over the API beforehand (by the step, as
 * یاشار), so «محصول … بدون تغییر …» can compare it with how it stood.
 */

// ---------------------------------------------------------------------------------------------
// The baseline

const productsNotedBeforeTheAction = new Map<string, ProductSummary>();

/** Notes product `name` as `GET products` reports it — what «… بدون تغییر …» compares with. */
export const NoteTheProduct = (name: string): Task =>
  Task.where(
    d`#actor notes product "${name}"`,
    Interaction.where(d`#actor remembers product "${name}"`, async (actor) => {
      productsNotedBeforeTheAction.set(
        name,
        await theProductNamed(actor, name),
      );
    }),
  );

/** «محصول «…» بدون تغییر در سیستم ثبت شده باشد» after a «تعریف محصول مشابه» — the product noted
 * before the action is still there, under its id, with the same name, family, values and place. */
export const EnsureProductIsUnchangedSinceNoted = (name: string): Task => {
  const noted = productsNotedBeforeTheAction.get(name);
  if (!noted) {
    throw new Error(
      `Product "${name}" was not noted before the action this step judges — expected the ` +
        "action's step to note it first.",
    );
  }
  return Task.where(
    d`#actor ensures product "${name}" is unchanged since noted`,
    ViewProductList(),
    Ensure.that(
      Question.about(d`product "${name}" (${noted.id})`, async (actor) =>
        (await actor.answer(TheProductList())).find(
          (candidate) => candidate.id === noted.id,
        ),
      ),
      equals<ProductSummary | undefined>(noted),
    ),
  );
};

// ---------------------------------------------------------------------------------------------
// The form

/** «… تعریف محصول مشابه «…» را انتخاب می کند» — the source's menu item in the product list, then
 * the new product form it opens (waited for by its heading). */
export const OpenTheSimilarProductFormOf = (sourceName: string): Task =>
  Task.where(
    d`#actor opens the similar product form of "${sourceName}"`,
    LocateProductsPage(),
    ChooseProductAction(sourceName, 'create-similar-product'),
    WaitUntil(ProductsPage.newProductFormHeading(), isVisible()),
  );

/** Waits until the form holds a manually named source — its name — so what the actor changes next is
 * not overwritten by the form filling itself in. */
const WaitForTheFormToHoldTheName = (sourceName: string): Task =>
  Task.where(
    d`#actor waits for the form to hold "${sourceName}"`,
    WaitUntil(ProductsPage.nameField(), isPresent()),
    WaitUntil(Value.of(ProductsPage.nameField()), equals(sourceName)),
  );

/** «فرم ثبت محصول جدید با نام «…» باز شود» — the new product form (not the edit one), holding that
 * name. */
export const EnsureTheNewProductFormIsOpenWithName = (name: string): Task =>
  Task.where(
    d`#actor ensures the new product form is open with name "${name}"`,
    WaitUntil(ProductsPage.newProductFormHeading(), isVisible()),
    WaitForTheFormToHoldTheName(name),
    Ensure.that(Value.of(ProductsPage.nameField()), equals(name)),
  );

/** «فرم ثبت محصول جدید با نام دستی «…» باز شود» (issue #141) — the new product form, its «نحوه
 * نام‌گذاری» on «دستی» and its «نام کامل» holding that name. */
export const EnsureTheNewProductFormIsOpenWithManualName = (
  name: string,
): Task =>
  Task.where(
    d`#actor ensures the new product form is open with the manual name "${name}"`,
    EnsureTheNewProductFormIsOpenWithName(name),
    WaitUntil(ProductsPage.namingOption('دستی'), isSelected()),
  );

/**
 * Saves the open product form and waits for the answer; a saved product closes the form and is
 * followed by the MI offer, which is declined («خیر», as `RegisterProduct.using` does), so the
 * scenario is not left behind its overlay. A refusal makes no offer, and fails here.
 */
const SaveTheProductForm = (): Task =>
  Task.where(
    '#actor saves the open product form',
    Click.on(ProductsPage.submitButton()),
    WaitForTheProductFormToBeAnswered(),
    DeclineTheMiOffer(),
    WaitUntil(ProductsPage.newProductFormHeading(), isGone()),
  );

export const RegisterSimilarProduct = {
  /** «… محصول مشابه «…» را با نام «…» ثبت می کند» */
  named: (sourceName: string, newName: string): Task =>
    Task.where(
      d`#actor registers a product similar to "${sourceName}" named "${newName}"`,
      OpenTheSimilarProductFormOf(sourceName),
      WaitForTheFormToHoldTheName(sourceName),
      Enter.theValue(newName).into(ProductsPage.nameField()),
      SaveTheProductForm(),
    ),

  /** «… از جزئیات محصول «…» محصول مشابهی با نام «…» ثبت می کند» (issue #139) — the same as
   * `named`, the form opened from the source's page rather than its row's menu. */
  namedFromTheProfileOf: (sourceName: string, newName: string): Task =>
    Task.where(
      d`#actor registers a product similar to "${sourceName}" named "${newName}" from its page`,
      OpenTheSimilarProductFormFromTheProfileOf(sourceName),
      WaitForTheFormToHoldTheName(sourceName),
      Enter.theValue(newName).into(ProductsPage.nameField()),
      SaveTheProductForm(),
    ),

  /** «… محصول مشابه «…» را با نام گذاری خودکار ثبت می کند» — a manually named source, the copy
   * switched to automatic naming: its family and values, left as they opened, make the name. */
  withAutomaticNaming: (sourceName: string): Task =>
    Task.where(
      d`#actor registers a product similar to "${sourceName}", named automatically`,
      OpenTheSimilarProductFormOf(sourceName),
      WaitForTheFormToHoldTheName(sourceName),
      ChooseProductNaming('automatic'),
      SaveTheProductForm(),
    ),

  /** «از روی محصول «…» محصول مشابهی با مقطع هادی «…» تعریف می کند» — one value changed, the others
   * left as they opened. */
  withAnotherValue: (
    sourceName: string,
    attribute: string,
    newValue: string,
  ): Task =>
    taskDependingOn(
      `#actor registers a product similar to "${sourceName}" with "${attribute}" "${newValue}"`,
      TheValueOf(sourceName, attribute),
      (currentValue) => [
        OpenTheSimilarProductFormOf(sourceName),
        WaitUntil(ProductsPage.attributeSelect(attribute), isPresent()),
        WaitUntil(
          Text.of(ProductsPage.attributeSelect(attribute)),
          includes(currentValue),
        ),
        ChooseAttributeValue(attribute, newValue),
        SaveTheProductForm(),
      ],
    ),
};

/** What product `name` has for `attribute`, read as the System Admin. */
const TheValueOf = (name: string, attribute: string) =>
  Question.about(`the "${attribute}" of product "${name}"`, async () => {
    const value = (await readAsTheSystemAdmin<ProductSummary[]>('products'))
      .find((product) => isTheProductNamed(product, name))
      ?.attributes.find(({ attributeName }) => attributeName === attribute);
    if (!value) {
      throw new Error(`Product "${name}" has no "${attribute}".`);
    }
    return value.valueName;
  });

/** «… بدون ذخیره از فرم ثبت محصول انصراف می دهد» — «انصراف», then the form is gone. */
export const CancelTheProductForm = (): Task =>
  Task.where(
    '#actor cancels the product form without saving',
    WaitUntil(ProductsPage.cancelButton(), isVisible()),
    Click.on(ProductsPage.cancelButton()),
    WaitUntil(ProductsPage.newProductFormHeading(), isGone()),
  );

/** «فرم ثبت محصول را بدون ذخیره می بندد» — the dialog head's «بستن», then the form is gone. */
export const CloseTheProductForm = (): Task =>
  Task.where(
    '#actor closes the product form without saving',
    WaitUntil(ProductsPage.closeButton(), isVisible()),
    Click.on(ProductsPage.closeButton()),
    WaitUntil(ProductsPage.newProductFormHeading(), isGone()),
  );
