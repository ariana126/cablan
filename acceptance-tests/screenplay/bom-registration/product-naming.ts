import { d, Task } from '@serenity-js/core';
import { Ensure, isLessThan } from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { Click, Enter } from '@serenity-js/web';
import { ConfirmTheCorrection } from '../common/correction-confirmation';
import { ProductsPage } from '../ui/products-page';
import { ProductNaming } from './product-details';
import {
  ChooseProductNaming,
  OpenEditProductForm,
  WaitForTheProductFormToBeAnswered,
} from './products-form';

/**
 * Issue #141 — how a product's full name is made (design
 * `docs/superpowers/specs/2026-11-30-manual-product-naming-design.md`). Path naming: the folder
 * names, then an optional closing phrase. Manual naming: the name exactly as typed. Changing the
 * naming is a change of the name, so a product in use refuses it unless the System Admin confirms
 * the correction.
 *
 * The naming changes here go through the product's edit dialog on `/products`: its «نحوه
 * نام‌گذاری», then the name field under that mode's label («نام کامل» / «عبارت تکمیلی»). Registering
 * with a naming is `register-product.ts`'s, the «تلاش …» attempts are `product-tree-products.ts`'s
 * (over the API), and the facts are `product-tree.ts`'s.
 */

/** In the open edit dialog: the naming chosen, the name typed under its label, saved. */
const RenameAs = (naming: ProductNaming, name: string): Task =>
  Task.where(
    d`#actor names the product ${naming === 'manual' ? 'manually' : 'by its path'}: "${name}"`,
    ChooseProductNaming(naming),
    Enter.theValue(name).into(
      naming === 'manual'
        ? ProductsPage.manualNameField()
        : ProductsPage.closingPhraseField(),
    ),
    Click.on(ProductsPage.submitButton()),
  );

export const ChangeTheNamingOfProduct = {
  /** «… نام محصول «…» را به نام دستی «…» تغییر می دهد» */
  toManual: (path: string, name: string): Task =>
    Task.where(
      d`#actor names product "${path}" manually "${name}"`,
      OpenEditProductForm(path),
      RenameAs('manual', name),
      WaitForTheProductFormToBeAnswered(),
    ),

  /** «… نام محصول «…» را به نام گذاری بر اساس مسیر با عبارت تکمیلی «…» تغییر می دهد» */
  toPath: (path: string, closingPhrase: string): Task =>
    Task.where(
      d`#actor names product "${path}" by its path, closing with "${closingPhrase}"`,
      OpenEditProductForm(path),
      RenameAs('path', closingPhrase),
      WaitForTheProductFormToBeAnswered(),
    ),
};

export const CorrectTheNamingOfProduct = {
  /** «یاشار نام محصول «…» را به نام دستی «…» تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را
   * تایید می کند» — the product is in use, so the save asks issue #110's confirmation. */
  toManual: (path: string, name: string): Task =>
    Task.where(
      d`#actor corrects product "${path}" to the manual name "${name}"`,
      OpenEditProductForm(path),
      RenameAs('manual', name),
      ConfirmTheCorrection(),
      WaitForTheProductFormToBeAnswered(),
    ),
};

/**
 * «وقتی امکان نام گذاری دستی راه اندازی می شود» — the carry-over is the migration that adds the
 * naming (every existing product path-named, its full name untouched). The suite has already
 * migrated the test stack once (`support/hooks.ts`'s `BeforeAll`); applying the migrations again is
 * idempotent, and is the only public door to "the capability being set up". The products the
 * precondition registered were sent without `naming`, as a client from before it would.
 */
export const SetUpManualNaming = (): Task =>
  Task.where(
    '#actor sets manual product naming up',
    Send.a(PostRequest.to('testing/migrations')),
    Ensure.that(LastResponse.status(), isLessThan(300)),
  );
