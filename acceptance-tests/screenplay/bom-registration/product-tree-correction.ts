import { d, Interaction, Question, Task } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { Click, Enter } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { ConfirmTheCorrection } from '../common/correction-confirmation';
import { ProductTreePage } from '../ui/product-tree-page';
import { ProductsPage } from '../ui/products-page';
import { read, readProducts, Reader } from './product-folder-records';
import { readTheMiWithCode } from './manufacturing-instruction-records';
import { ChooseProductNaming, OpenEditProductForm } from './products-form';
import { SubmitTheCodeOfFolder } from './product-tree-edits';

/**
 * The System Admin's exceptions in the product tree (product-tree.feature, issue #110's
 * confirmation): correcting the code of a folder with a product in use below it, and the code or
 * naming of a product in use — each confirmed with «اعمال در اطلاعات و سوابق مرتبط»
 * (`ui/correction-confirmation-dialog.ts`) and carried into every record naming the product. Facts
 * read those records over the API. A manual name corrected to another is issue #110's
 * `record-correction.ts#CorrectProduct`.
 */

export const CorrectTheCodeOfFolder = {
  /** «یاشار کد پوشه «…» را به «…» تغییر می دهد و اعمال آن … را تایید می کند» */
  using: (path: string, code: string): Task =>
    Task.where(
      d`#actor corrects the code of folder "${path}" to "${code}"`,
      SubmitTheCodeOfFolder(path, code),
      ConfirmTheCorrection(),
      WaitUntil(ProductTreePage.folderCodeDialog(), isGone()),
    ),
};

/** The open product form saved as a correction: confirmed, then the form closed. */
export const SaveTheOpenProductFormAsACorrection = (): Task =>
  Task.where(
    '#actor saves the open product form, confirming the correction',
    Click.on(ProductsPage.submitButton()),
    ConfirmTheCorrection(),
    WaitUntil(ProductsPage.submitButton(), isGone()),
  );

export const CorrectTheCodeOfProduct = {
  /** «یاشار کد محصول «…» را به «…» تغییر می دهد و اعمال آن … را تایید می کند» */
  using: (name: string, code: string): Task =>
    Task.where(
      d`#actor corrects the code of product "${name}" to "${code}"`,
      OpenEditProductForm(name),
      Enter.theValue(code).into(ProductsPage.codeField()),
      SaveTheOpenProductFormAsACorrection(),
    ),
};

export const CorrectTheNamingOfProduct = {
  /** «یاشار نام محصول «…» را به نام دستی «…» تغییر می دهد و اعمال آن … را تایید می کند» */
  toManual: (name: string, manualName: string): Task =>
    Task.where(
      d`#actor corrects product "${name}" to the manual name "${manualName}"`,
      OpenEditProductForm(name),
      ChooseProductNaming('manual'),
      Enter.theValue(manualName).into(ProductsPage.nameField()),
      SaveTheOpenProductFormAsACorrection(),
    ),
};

// ---------------------------------------------------------------------------------------------
// The snapshots (the plan's Contract: `productName` = the full name, `productCode` = the full code)

interface ProductSnapshot {
  productName: string;
  /** Null only for a product from before the tree, until the carry-over runs. */
  productCode: string | null;
}

const theOne = <T>(matches: T[], what: string): T => {
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one ${what}, found ${matches.length}.`);
  }
  return matches[0];
};

const theDailyBomSnapshot = async (
  actor: Reader,
  orderNumber: string,
): Promise<ProductSnapshot> => {
  const { id } = theOne(
    (
      await read<Array<{ id: string; orderNumber: string }>>(actor, 'boms')
    ).filter((bom) => bom.orderNumber === orderNumber),
    `daily BOM "${orderNumber}"`,
  );
  const bom = await read<ProductSnapshot>(actor, `boms/${id}`);
  return { productName: bom.productName, productCode: bom.productCode };
};

const ensuring = async <T>(
  actor: Reader,
  description: string,
  actual: T,
  expected: T,
): Promise<void> =>
  Ensure.that(
    Question.about(description, () => actual),
    equals(expected),
  ).performAs(actor);

/** The product an MI names (MI, plan `2026-12-07-manufacturing-information.md`). */
const theMiSnapshot = async (
  actor: Reader,
  miCode: string,
): Promise<ProductSnapshot & { productId: string }> => {
  const mi = await readTheMiWithCode(actor, miCode);
  return {
    productName: mi.productName,
    productCode: mi.productCode ?? '',
    productId: mi.productId,
  };
};

/** «روش تولید «…» و آنالیز روزانه «…» کد کامل محصول را «…» نشان دهند» */
export const EnsureMiAndDailyBomShowFullCode = (
  miCode: string,
  orderNumber: string,
  fullCode: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures MI "${miCode}" and daily BOM "${orderNumber}" show full code "${fullCode}"`,
    async (actor) => {
      await ensuring(
        actor,
        d`the product code MI "${miCode}" shows`,
        (await theMiSnapshot(actor, miCode)).productCode,
        fullCode,
      );
      await ensuring(
        actor,
        d`the product code daily BOM "${orderNumber}" shows`,
        (await theDailyBomSnapshot(actor, orderNumber)).productCode,
        fullCode,
      );
    },
  );

/** «روش تولید «…» (همچنان) مربوط به محصول «…» باشد» — it names the product by that full name, and
 * points at the product of that full name. */
export const EnsureMiBelongsToTreeProduct = (
  miCode: string,
  fullName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures MI "${miCode}" belongs to product "${fullName}"`,
    async (actor) => {
      const mi = await theMiSnapshot(actor, miCode);
      await ensuring(
        actor,
        d`the product MI "${miCode}" names`,
        mi.productName,
        fullName,
      );
      const products = await readProducts(actor);
      await ensuring(
        actor,
        d`the full name of the product MI "${miCode}" points at`,
        products.find((product) => product.id === mi.productId)?.fullName,
        fullName,
      );
    },
  );

/** «روش تولید «…» و آنالیز روزانه «…» مربوط به محصول «…» باشند» */
export const EnsureMiAndDailyBomBelongToProduct = (
  miCode: string,
  orderNumber: string,
  fullName: string,
): Task =>
  Task.where(
    d`#actor ensures MI "${miCode}" and daily BOM "${orderNumber}" belong to "${fullName}"`,
    EnsureMiBelongsToTreeProduct(miCode, fullName),
    Interaction.where(
      d`#actor ensures daily BOM "${orderNumber}" names "${fullName}"`,
      async (actor) =>
        ensuring(
          actor,
          d`the product daily BOM "${orderNumber}" names`,
          (await theDailyBomSnapshot(actor, orderNumber)).productName,
          fullName,
        ),
    ),
  );

/** «روش تولید «…» کد کامل جدید آن محصول را نشان دهد» — the full code the product it points at has
 * now. */
export const EnsureMiShowsTheCurrentFullCodeOfItsProduct = (
  miCode: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures MI "${miCode}" shows its product's full code`,
    async (actor) => {
      const mi = await theMiSnapshot(actor, miCode);
      const product = (await readProducts(actor)).find(
        ({ id }) => id === mi.productId,
      );
      if (!product?.fullCode) {
        throw new Error(`The product of MI "${miCode}" has no full code.`);
      }
      await ensuring(
        actor,
        d`the product code MI "${miCode}" shows`,
        mi.productCode,
        product.fullCode,
      );
    },
  );
