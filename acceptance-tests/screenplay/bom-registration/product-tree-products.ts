import { d, Interaction, Task } from '@serenity-js/core';
import { PatchRequest, PostRequest, Send } from '@serenity-js/rest';
import { Click, Enter } from '@serenity-js/web';
import { readAsTheSystemAdmin } from '../common/observer';
import { withTheCorrectionApplied } from '../common/correction-confirmation';
import { ProductsPage } from '../ui/products-page';
import {
  freshComponentInProduct,
  freshProductCode,
  freshProductDetails,
  rememberAttempt,
  NewProductDetails,
  ProductNaming,
} from './product-details';
import { ProductFolderSummary, theFolderIdAt } from './product-folder-records';
import { MoveTreeNode } from './product-folders';
import { productAt } from './product-tree';
import {
  OpenEditProductForm,
  RegisterUnderlyingComponentsAndMaterials,
  WaitForTheProductFormToBeAnswered,
} from './products-form';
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
  /** «… محصول «X» (با کد «C») را در پوشه «A › B» / در ریشه درخت ثبت می کند» — the new product
   * form, its «کد» and «پوشه» filled (a fresh code when the step names none). */
  using: (
    folderPath: string,
    name: string,
    code?: string,
    naming?: ProductNaming,
  ): Task => {
    const details = freshProductDetails({
      name,
      folder: folderPath,
      ...(code === undefined ? {} : { code }),
      ...(naming === undefined ? {} : { naming }),
    });
    rememberAttempt<NewProductDetails>(details);
    return RegisterProduct.using(details);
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
 * «… تلاش می کند محصول «X» (با کد «C») را در پوشه «…» / با نام «…» و کد «…» در ریشه درخت ثبت کند» —
 * `POST products` with a fresh composition, registered first (an unregistered one would be refused
 * for that instead). An empty name or code is sent as it is: that is the attempt. `naming` (issue
 * #141) is sent only when given, so an attempt that names none is path-named by default.
 */
export const AttemptToRegisterProductInTheTree = (
  folderPath: string,
  name: string,
  code?: string,
  naming?: ProductNaming,
): Task => {
  const components = [freshComponentInProduct()];
  return Task.where(
    d`#actor attempts to register product "${name}" in "${folderPath}" (via API)`,
    RegisterUnderlyingComponentsAndMaterials(components),
    Interaction.where(d`#actor sends product "${name}"`, async (actor) => {
      const { folders } = await theTreeAsTheSystemAdmin();
      const folderId = theFolderIdAt(folders, folderPath);
      await Send.a(
        PostRequest.to('products').with({
          name,
          code: code ?? freshProductCode(),
          ...(folderId === null ? {} : { folderId }),
          ...(naming === undefined ? {} : { naming }),
          components: components.map((component) => ({
            name: component.name,
            materials: component.materials.map((material) => ({
              name: material.name,
            })),
          })),
        }),
      ).performAs(actor);
    }),
  );
};

export const ChangeTheCodeOfProduct = {
  /** «… کد محصول «…» را به «…» تغییر می دهد» — the node's «ویرایش», its «کد», «ثبت محصول». */
  using: (path: string, code: string): Task =>
    Task.where(
      d`#actor changes the code of product "${path}" to "${code}"`,
      OpenEditProductForm(path),
      Enter.theValue(code).into(ProductsPage.codeField()),
      Click.on(ProductsPage.submitButton()),
      WaitForTheProductFormToBeAnswered(),
    ),
};

export const MoveProduct = {
  /** «… محصول «…» را به پوشه «…» منتقل می کند» — the node's «انتقال», «مقصد», «انتقال». */
  using: (path: string, destinationPath: string): Task =>
    MoveTreeNode(path, destinationPath),
};

/** `PATCH products/:id` — the product's current code unless the change is to it (required). */
const PatchTheProductAt = (
  path: string,
  description: string,
  changesFor: (
    product: ProductSummary,
    folders: ProductFolderSummary[],
  ) => object,
): Interaction =>
  Interaction.where(description, async (actor) => {
    const { folders } = await theTreeAsTheSystemAdmin();
    const product = await theProductAt(path);
    await Send.a(
      PatchRequest.to(`products/${product.id}`).with({
        code: product.code,
        ...changesFor(product, folders),
      }),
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
      (_product, folders) => ({
        folderId: theFolderIdAt(folders, destinationPath),
      }),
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
