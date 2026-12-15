import { d, Interaction, Task } from '@serenity-js/core';
import { PatchRequest, PostRequest, Send } from '@serenity-js/rest';
import { Click, Enter } from '@serenity-js/web';
import { isGone } from '../common/is-gone';
import { WaitUntil } from '../common/polling';
import { readAsTheSystemAdmin } from '../common/observer';
import { withTheCorrectionApplied } from '../common/correction-confirmation';
import { ProductTreePage } from '../ui/product-tree-page';
import { ProductsPage } from '../ui/products-page';
import {
  freshProductDetails,
  rememberAttempt,
  NewProductDetails,
  ProductNaming,
} from './product-details';
import { ProductFolderSummary, theFolderIdAt } from './product-folder-records';
import { MoveTreeNode } from './product-folders';
import { ownNameOf } from './product-path';
import { aimTheAttemptAt, productAt } from './product-tree';
import {
  OpenEditProductForm,
  WaitForTheProductFormToBeAnswered,
} from './products-form';
import { EditProduct } from './edit-product';
import { RegisterProduct } from './register-product';
import { ProductSummary } from './view-product-list';

/**
 * A product's place in the product tree (product-tree.feature): registered in a folder or at the
 * root, its own code changed, moved — through `/products` for the plain-voiced `When`s, over the API
 * (`POST products`, `PATCH products/:id` with `code` / `folderId`) for every «تلاش …».
 *
 * The product's composition is never what these scenarios are about, so each gets a fresh one.
 */

export const RegisterProductInTheTree = {
  /** «… محصول «X» را در پوشه «A › B» / در ریشه درخت ثبت می کند» — the new product form, its name
   * and «پوشه» filled; it has no «کد» (issue #148), and closes once the product is registered. */
  using: (folderPath: string, name: string, naming?: ProductNaming): Task => {
    const details = freshProductDetails({
      name,
      folder: folderPath,
      ...(naming === undefined ? {} : { naming }),
    });
    rememberAttempt<NewProductDetails>(details);
    return Task.where(
      d`#actor registers product "${name}" in "${folderPath}"`,
      RegisterProduct.using(details),
      WaitUntil(ProductsPage.newProductFormHeading(), isGone()),
    );
  },
};

/** Ids are looked up as یاشار: the refused roles may not read the tree. */
const theTreeAsTheSystemAdmin = async () => ({
  folders:
    await readAsTheSystemAdmin<ProductFolderSummary[]>('product-folders'),
  products: await readAsTheSystemAdmin<ProductSummary[]>('products'),
});

const theProductAt = async (path: string): Promise<ProductSummary> => {
  const { folders, products } = await theTreeAsTheSystemAdmin();
  const product = productAt(products, folders, path);
  if (!product) {
    throw new Error(`No product is registered at "${path}".`);
  }
  return product;
};

/**
 * «… تلاش می کند محصول «X» را در پوشه «…» / با نام «…» در ریشه درخت ثبت کند» — `POST products`
 * (`RegisterProductDto`: a product has no composition since the MI, and no code is sent since issue
 * #148). An empty name is sent as it is: that is the attempt. `naming` (issue #141) is sent only when given, so
 * an attempt that names none is path-named by default.
 */
export const AttemptToRegisterProductInTheTree = (
  folderPath: string,
  name: string,
  naming?: ProductNaming,
): Task =>
  Task.where(
    d`#actor attempts to register product "${name}" in "${folderPath}" (via API)`,
    Interaction.where(d`#actor sends product "${name}"`, async (actor) => {
      const { folders } = await theTreeAsTheSystemAdmin();
      const folderId = theFolderIdAt(folders, folderPath);
      aimTheAttemptAt(folderId);
      await Send.a(
        PostRequest.to('products').with({
          name,
          ...(folderId === null ? {} : { folderId }),
          ...(naming === undefined ? {} : { naming }),
        }),
      ).performAs(actor);
    }),
  );

export const ChangeTheCodeOfProduct = {
  /** «… کد محصول «…» را به «…» تغییر می دهد» — the node's «ویرایش», its «کد», «ثبت محصول». */
  using: (path: string, code: string): Task =>
    Task.where(
      d`#actor changes the code of product "${path}" to "${code}"`,
      OpenEditProductForm(path),
      Enter.theValue(code).into(ProductsPage.codeField()),
      Click.on(ProductsPage.submitButton()),
      WaitForTheProductFormToBeAnswered(),
      WaitUntil(ProductsPage.codeField(), isGone()),
    ),
};

/** «… نام محصول «…» را به «…» تغییر می دهد» — the node's «ویرایش», its name alone changed («کد» left
 * as it opened), accepted: the form closes. */
export const RenameProduct = {
  using: (path: string, name: string): Task =>
    Task.where(
      d`#actor renames product "${path}" to "${name}"`,
      EditProduct.using(path, { name }),
      WaitUntil(ProductsPage.nameField(), isGone()),
    ),
};

export const MoveProduct = {
  /** «… محصول «…» را به پوشه «…» منتقل می کند» — the node's «انتقال», «مقصد», «انتقال»; accepted:
   * the dialog closes. */
  using: (path: string, destinationPath: string): Task =>
    Task.where(
      d`#actor moves product "${path}" to "${destinationPath}"`,
      MoveTreeNode(path, destinationPath),
      WaitUntil(ProductTreePage.moveDialog(ownNameOf(path)), isGone()),
    ),
};

/** `PATCH products/:id` with the changes alone: what is not named stays as it is. */
const PatchTheProductAt = (
  path: string,
  description: string,
  changesFor: (folders: ProductFolderSummary[]) => object,
): Interaction =>
  Interaction.where(description, async (actor) => {
    const { folders } = await theTreeAsTheSystemAdmin();
    const product = await theProductAt(path);
    await Send.a(
      PatchRequest.to(`products/${product.id}`).with(changesFor(folders)),
    ).performAs(actor);
  });

export const AttemptToChangeTreeProduct = {
  /** «… تلاش می کند کد محصول «…» را به «…» تغییر دهد» */
  code: (path: string, code: string): Interaction =>
    PatchTheProductAt(
      path,
      `#actor attempts to change the code of product "${path}" to "${code}" (via API)`,
      () => ({ code }),
    ),

  /** «… تلاش می کند محصول «…» را به پوشه «…» منتقل کند» */
  folder: (path: string, destinationPath: string): Interaction =>
    PatchTheProductAt(
      path,
      `#actor attempts to move product "${path}" to "${destinationPath}" (via API)`,
      (folders) => {
        const folderId = theFolderIdAt(folders, destinationPath);
        aimTheAttemptAt(folderId);
        return { folderId };
      },
    ),

  /** «یاشار تلاش می کند نام محصول «…» را به «…» تغییر دهد و اعمال آن را تایید کند» — the System
   * Admin's correction, confirmed (`applyToRelatedRecords: true`). */
  nameWithTheCorrectionApplied: (path: string, newName: string): Interaction =>
    PatchTheProductAt(
      path,
      `#actor attempts to correct the name of product "${path}" to "${newName}" (via API)`,
      () => withTheCorrectionApplied({ name: newName }),
    ),

  /** «… تلاش می کند نام محصول «…» را به نام دستی «…» تغییر دهد» (issue #141) — the naming changed
   * with the name, which is a name edit: refused for a product in use. */
  manualName: (path: string, name: string): Interaction =>
    PatchTheProductAt(
      path,
      `#actor attempts to name product "${path}" manually "${name}" (via API)`,
      () => ({ name, naming: 'manual' }),
    ),
};
