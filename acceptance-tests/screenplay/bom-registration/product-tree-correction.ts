import {
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { Click, Enter } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { ConfirmTheCorrection } from '../common/correction-confirmation';
import { withLatinDigits } from '../common/persian-digits';
import { ProductTreePage } from '../ui/product-tree-page';
import { ProductsPage } from '../ui/products-page';
import { readAsTheSystemAdmin } from '../common/observer';
import {
  folderAt,
  ProductFolderSummary,
  read,
  Reader,
} from './product-folder-records';
import { EditFolder, FolderChanges, MoveTreeNode } from './product-folders';
import { readTheMiWithCode } from './manufacturing-instruction-records';
import { ownNameOf, parentPathOf, pathOf, segmentsOf } from './product-path';
import { OpenEditProductForm } from './products-form';

/**
 * The System Admin's exceptions in the product tree (product-tree.feature, issue #110's
 * confirmation): correcting a folder's code or name with a product in use below it, and moving a
 * product in use — each confirmed with «اعمال در اطلاعات و سوابق مرتبط» (`ui/correction-
 * confirmation-dialog.ts`) and carried into every standard and daily BOM snapshot. The product's
 * own name correction is issue #110's `record-correction.ts#CorrectProduct`. Facts read the
 * snapshots over the API.
 */

export const CorrectFolder = {
  /** «یاشار کد پوشه «…» را به «…» تغییر می دهد و اعمال آن … را تایید می کند» — the folder dialog,
   * then the confirmation, then the dialog closed. */
  using: (path: string, changes: FolderChanges): Task =>
    Task.where(
      d`#actor corrects folder "${path}"`,
      EditFolder.using(path, changes),
      ConfirmTheCorrection(),
      WaitUntil(ProductTreePage.folderDialog(), isGone()),
    ),

  /**
   * «یاشار نام پوشه «…» را به «…» تغییر می دهد و اعمال آن … را تایید می کند» (issue #141) — as
   * `using`, then waits until the system holds the folder under its new name (read as یاشار). The
   * scenario's `Then` is about what did *not* change (a manual product's full name), so without
   * this a correction that never landed would pass it.
   */
  renaming: (path: string, name: string): Task =>
    Task.where(
      d`#actor corrects the name of folder "${path}" to "${name}"`,
      CorrectFolder.using(path, { name }),
      WaitUntil(
        IsThereAFolderAt(pathOf([...segmentsOf(parentPathOf(path)), name])),
        equals(true),
      ),
    ),
};

/** Whether a folder is registered at `path`, read as یاشار. */
const IsThereAFolderAt = (path: string): QuestionAdapter<boolean> =>
  Question.about(
    d`whether a folder is registered at "${path}"`,
    async () =>
      folderAt(
        await readAsTheSystemAdmin<ProductFolderSummary[]>('product-folders'),
        path,
      ) !== undefined,
  );

export const CorrectTheCodeOfProduct = {
  /** «یاشار کد محصول «…» را به «…» تغییر می دهد و اعمال آن … را تایید می کند» — the product form,
   * then the confirmation, then the form closed. */
  using: (path: string, code: string): Task =>
    Task.where(
      d`#actor corrects the code of product "${path}" to "${code}"`,
      OpenEditProductForm(path),
      Enter.theValue(code).into(ProductsPage.codeField()),
      Click.on(ProductsPage.submitButton()),
      ConfirmTheCorrection(),
      WaitUntil(ProductsPage.codeField(), isGone()),
    ),
};

export const MoveProductInUse = {
  /** «یاشار محصول «…» را به پوشه «…» منتقل می کند و اعمال آن … را تایید می کند» */
  using: (path: string, destinationPath: string): Task =>
    Task.where(
      d`#actor moves product "${path}" in use to "${destinationPath}"`,
      MoveTreeNode(path, destinationPath),
      ConfirmTheCorrection(),
      WaitUntil(ProductTreePage.moveDialog(ownNameOf(path)), isGone()),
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

const theStandardBomNamed = async (
  actor: Reader,
  miCode: string,
): Promise<ProductSnapshot & { productId: string }> =>
  theOne(
    (
      await read<
        Array<ProductSnapshot & { miCode: string; productId: string }>
      >(actor, 'standard-boms')
    ).filter(
      (candidate) =>
        withLatinDigits(candidate.miCode) === withLatinDigits(miCode),
    ),
    `standard BOM "${miCode}"`,
  );

const theStandardBomSnapshot = async (
  actor: Reader,
  miCode: string,
): Promise<ProductSnapshot> => {
  const standardBom = await theStandardBomNamed(actor, miCode);
  return {
    productName: standardBom.productName,
    productCode: standardBom.productCode,
  };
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

/** «آنالیز استاندارد «…» و آنالیز روزانه «…» کد کامل محصول را «…» نشان دهند» */
export const EnsureStandardAndDailyBomShowFullCode = (
  miCode: string,
  orderNumber: string,
  fullCode: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures standard BOM "${miCode}" and daily BOM "${orderNumber}" show full code "${fullCode}"`,
    async (actor) => {
      await ensuring(
        actor,
        d`the product code standard BOM "${miCode}" shows`,
        (await theStandardBomSnapshot(actor, miCode)).productCode,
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

/** «آنالیز استاندارد «…» و آنالیز روزانه «…» مربوط به محصول «…» با کد «…» باشند» */
export const EnsureStandardAndDailyBomBelongToProductWithCode = (
  miCode: string,
  orderNumber: string,
  fullName: string,
  fullCode: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures standard BOM "${miCode}" and daily BOM "${orderNumber}" belong to "${fullName}" (${fullCode})`,
    async (actor) => {
      const expected: ProductSnapshot = {
        productName: fullName,
        productCode: fullCode,
      };
      await ensuring(
        actor,
        d`the product standard BOM "${miCode}" names`,
        await theStandardBomSnapshot(actor, miCode),
        expected,
      );
      await ensuring(
        actor,
        d`the product daily BOM "${orderNumber}" names`,
        await theDailyBomSnapshot(actor, orderNumber),
        expected,
      );
    },
  );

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
      const products = await read<Array<{ id: string; fullName: string }>>(
        actor,
        'products',
      );
      await ensuring(
        actor,
        d`the full name of the product MI "${miCode}" points at`,
        products.find((product) => product.id === mi.productId)?.fullName,
        fullName,
      );
    },
  );

/** «روش تولید «…» و آنالیز روزانه «…» مربوط به محصول «…» (با کد «…») باشند» */
export const EnsureMiAndDailyBomBelongToProduct = (
  miCode: string,
  orderNumber: string,
  fullName: string,
  fullCode?: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures MI "${miCode}" and daily BOM "${orderNumber}" belong to "${fullName}"`,
    async (actor) => {
      const { productName, productCode } = await theMiSnapshot(actor, miCode);
      const daily = await theDailyBomSnapshot(actor, orderNumber);
      await ensuring(
        actor,
        d`the product MI "${miCode}" names`,
        fullCode === undefined ? productName : { productName, productCode },
        fullCode === undefined
          ? fullName
          : { productName: fullName, productCode: fullCode },
      );
      await ensuring(
        actor,
        d`the product daily BOM "${orderNumber}" names`,
        fullCode === undefined ? daily.productName : daily,
        fullCode === undefined
          ? fullName
          : { productName: fullName, productCode: fullCode },
      );
    },
  );
