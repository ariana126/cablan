import { d, Question, QuestionAdapter, Task } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import {
  By,
  Click,
  Enter,
  isVisible,
  PageElements,
  Text,
  Value,
} from '@serenity-js/web';
import { fromRenderedNumber, withLatinDigits } from '../common/persian-digits';
import { WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { ProductDetailsDialog } from '../ui/product-details-dialog';
import { ProductTreePage } from '../ui/product-tree-page';
import { ProductsPage } from '../ui/products-page';
import {
  LocateProductsPage,
  RevealTheTreeNode,
  WaitForTheProductFormToBeAnswered,
} from './products-form';
import { fullNameOf, ownNameOf, segmentsOf } from './product-path';

/**
 * Issue #139 — a product's details, opened by clicking it in the product tree (design
 * `docs/superpowers/specs/2026-11-29-product-details-dialog-design.md`). The dialog is one more
 * door to the existing product form: its «ویرایش» and «تعریف محصول مشابه» close it and open that
 * form exactly as the node menu's items do, so everything after the form opens is the existing
 * tasks' (`edit-product.ts`, `similar-product.ts`).
 *
 * Browser throughout: the details are what a person reads on screen.
 */

/** A component as the details list it: its name and its materials, in order. */
export interface DetailsComponent {
  name: string;
  materials: string[];
}

const MATERIALS_LABEL = 'مواد اولیه:';

const collapsed = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Reads one component item — «هادی مواد اولیه: مسی، آلومینیوم» — into its name and materials. */
const componentFrom = (itemText: string): DetailsComponent => {
  const text = collapsed(itemText);
  const at = text.indexOf(MATERIALS_LABEL);
  if (at < 0) {
    return { name: text, materials: [] };
  }
  return {
    name: text.slice(0, at).trim(),
    materials: text
      .slice(at + MATERIALS_LABEL.length)
      .split('،')
      .map((material) => material.trim())
      .filter((material) => material.length > 0),
  };
};

// ---------------------------------------------------------------------------------------------
// Opening the details

/** «… روی محصول «…» در درخت محصولات کلیک می کند» — the product (its path, or a bare root name)
 * found in the tree, its row clicked, and the details dialog waited for. */
export const OpenTheProductDetails = (path: string): Task =>
  Task.where(
    d`#actor opens the details of product "${path}" from the product tree`,
    LocateProductsPage(),
    RevealTheTreeNode(path),
    Click.on(ProductTreePage.node(ownNameOf(path))),
    WaitUntil(ProductDetailsDialog.dialog(), isVisible()),
  );

/** «ویرایش» in the open details: the details close and the product edit form opens, holding the
 * product's own name (waited for, so what the actor types next is not overwritten by the fill). */
const OpenTheEditFormFromTheDetailsOf = (path: string): Task =>
  Task.where(
    d`#actor opens the edit form of "${path}" from its details`,
    OpenTheProductDetails(path),
    WaitUntil(ProductDetailsDialog.editButton(), isVisible()),
    Click.on(ProductDetailsDialog.editButton()),
    WaitUntil(ProductDetailsDialog.dialog(), isGone()),
    WaitUntil(ProductsPage.nameField(), isVisible()),
    WaitUntil(Value.of(ProductsPage.nameField()), equals(ownNameOf(path))),
  );

/** «تعریف محصول مشابه» in the open details: the details close and the new product form opens
 * (waited for by its heading). Filling it in is `similar-product.ts`'s. */
export const OpenTheSimilarProductFormFromTheDetailsOf = (path: string): Task =>
  Task.where(
    d`#actor opens the similar product form of "${path}" from its details`,
    OpenTheProductDetails(path),
    WaitUntil(ProductDetailsDialog.similarProductButton(), isVisible()),
    Click.on(ProductDetailsDialog.similarProductButton()),
    WaitUntil(ProductDetailsDialog.dialog(), isGone()),
    WaitUntil(ProductsPage.newProductFormHeading(), isVisible()),
  );

/** «… از جزئیات محصول «…» نام آن را به «…» تغییر می دهد» — the edit form opened from the details,
 * the name changed, saved, and the answer waited for. */
export const RenameProductFromItsDetails = (
  path: string,
  newName: string,
): Task =>
  Task.where(
    d`#actor renames product "${path}" to "${newName}" from its details`,
    OpenTheEditFormFromTheDetailsOf(path),
    Enter.theValue(newName).into(ProductsPage.nameField()),
    Click.on(ProductsPage.submitButton()),
    WaitForTheProductFormToBeAnswered(),
  );

// ---------------------------------------------------------------------------------------------
// What the details say

/** The value the open details give for `term` («نام کامل», «پوشه», …), whitespace collapsed;
 * `(missing)` when no such term is shown. */
const TheDetail = (term: string): QuestionAdapter<string> =>
  Question.about(d`the product details' "${term}"`, async (actor) => {
    const terms = (
      await actor.answer(Text.ofAll(ProductDetailsDialog.terms()))
    ).map(collapsed);
    const values = (
      await actor.answer(Text.ofAll(ProductDetailsDialog.values()))
    ).map(collapsed);
    const index = terms.indexOf(term);
    return index < 0 ? '(missing)' : (values[index] ?? '');
  });

/** The components the open details list, in order. */
const TheComponentsOfTheDetails = (): QuestionAdapter<DetailsComponent[]> =>
  Question.about("the product details' components", async (actor) =>
    (await actor.answer(Text.ofAll(ProductDetailsDialog.components()))).map(
      componentFrom,
    ),
  );

/** The details' «پوشه» as a full name; «ریشه» stays as it is. The page may write a path with «›»
 * instead of spaces, which reads the same once joined. */
const TheFolderOfTheDetails = (): QuestionAdapter<string> =>
  Question.about("the product details' folder", async (actor) => {
    const folder = await actor.answer(TheDetail('پوشه'));
    return folder === 'ریشه' ? folder : fullNameOf(folder);
  });

/** «در جزئیات محصول نام «…» نمایش داده شود» — the details' «نام کامل» is that product's full
 * name. */
export const EnsureTheProductDetailsShowTheName = (path: string): Task =>
  Task.where(
    d`#actor ensures the product details show the name "${path}"`,
    WaitUntil(ProductDetailsDialog.dialog(), isVisible()),
    WaitUntil(TheDetail('نام کامل'), equals(fullNameOf(path))),
    Ensure.that(TheDetail('نام کامل'), equals(fullNameOf(path))),
  );

/** «اجزای جزئیات محصول به ترتیب … باشند» — exactly those components, in that order, each with
 * exactly its materials. */
export const EnsureTheProductDetailsListTheComponents = (
  expected: DetailsComponent[],
): Task =>
  Task.where(
    d`#actor ensures the product details list the components ${expected}`,
    WaitUntil(TheComponentsOfTheDetails(), equals(expected)),
    Ensure.that(TheComponentsOfTheDetails(), equals(expected)),
  );

/** «پوشه محصول در جزئیات آن «…» باشد» — the details' «پوشه» names that folder (the empty path
 * being «ریشه»). */
export const EnsureTheProductDetailsShowTheFolder = (
  folderPath: string,
): Task => {
  const expected =
    segmentsOf(folderPath).length === 0 ? 'ریشه' : fullNameOf(folderPath);
  return Task.where(
    d`#actor ensures the product details show the folder "${folderPath}"`,
    WaitUntil(ProductDetailsDialog.dialog(), isVisible()),
    WaitUntil(TheFolderOfTheDetails(), equals(expected)),
    Ensure.that(TheFolderOfTheDetails(), equals(expected)),
  );
};

/** «ویرایش و تعریف محصول مشابه در جزئیات محصول به او پیشنهاد شود» — both actions are offered in
 * the open details. */
export const EnsureTheProductDetailsOfferEditAndSimilarProduct = (): Task =>
  Task.where(
    '#actor ensures the product details offer editing and a similar product',
    WaitUntil(ProductDetailsDialog.editButton(), isVisible()),
    WaitUntil(ProductDetailsDialog.similarProductButton(), isVisible()),
  );

/** One MI as the details list it. */
export interface DetailsMi {
  miCode: string;
  standardLength: string;
}

/** The details' MI table, a row per MI, by column header; lengths compared as numbers. */
const TheMisOfTheDetails = (): QuestionAdapter<DetailsMi[]> =>
  Question.about("the product details' MIs", async (actor) => {
    const headers = (
      await actor.answer(Text.ofAll(ProductDetailsDialog.miHeaders()))
    ).map(collapsed);
    const codeAt = headers.indexOf('کد MI');
    const lengthAt = headers.indexOf('متراژ استاندارد');
    const rows = await actor.answer(ProductDetailsDialog.miRows());
    const mis: DetailsMi[] = [];
    for (const row of rows) {
      const cells = (
        await actor.answer(
          Text.ofAll(PageElements.located(By.role('cell')).of(row)),
        )
      ).map(collapsed);
      mis.push({
        miCode: withLatinDigits(cells[codeAt] ?? ''),
        // `persianNumber` groups thousands («۱٬۰۰۰»).
        standardLength: String(
          Number(fromRenderedNumber(cells[lengthAt] ?? '')),
        ),
      });
    }
    return mis;
  });

/** «روش های تولید جزئیات محصول به صورت زیر باشند:» — exactly those MIs, in that order. */
export const EnsureTheProductDetailsListTheMis = (
  expected: DetailsMi[],
): Task => {
  const normalised = expected.map((mi) => ({
    miCode: withLatinDigits(mi.miCode),
    standardLength: String(Number(withLatinDigits(mi.standardLength))),
  }));
  return Task.where(
    d`#actor ensures the product details list the MIs ${expected}`,
    WaitUntil(ProductDetailsDialog.miTable(), isVisible()),
    WaitUntil(TheMisOfTheDetails(), equals(normalised)),
    Ensure.that(TheMisOfTheDetails(), equals(normalised)),
  );
};

/** «در جزئیات محصول گفته شود که برای این محصول هنوز روش تولیدی تعریف نشده است». */
export const EnsureTheProductDetailsSayThereIsNoMi = (): Task =>
  Task.where(
    '#actor ensures the product details say the product has no MI yet',
    WaitUntil(ProductDetailsDialog.noMiNote(), isVisible()),
  );
