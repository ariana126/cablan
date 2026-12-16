import {
  AnswersQuestions,
  Check,
  d,
  Interaction,
  Task,
} from '@serenity-js/core';
import { isPresent } from '@serenity-js/assertions';
import { PatchRequest, Send } from '@serenity-js/rest';
import { Click, Enter } from '@serenity-js/web';
import { withTheCorrectionApplied } from '../common/correction-confirmation';
import {
  theDialogWasNotAnswered,
  theOpenDialogShowsAnAlert,
} from '../common/dialog-answer';
import { isGone } from '../common/is-gone';
import { readAsTheSystemAdmin } from '../common/observer';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { CorrectionConfirmationDialog } from '../ui/correction-confirmation-dialog';
import { ProductTreePage } from '../ui/product-tree-page';
import { ProductsPage } from '../ui/products-page';
import { EditProduct } from './edit-product';
import { ProductFolderSummary, theFolderAt } from './product-folder-records';
import { isTheProductNamed } from './product-path';
import {
  ChooseProductNaming,
  OpenEditProductForm,
  WaitForTheProductFormToBeAnswered,
} from './products-form';
import { OpenTheCodeDialogOfFolder } from './product-tree-browsing';
import { ProductSummary } from './view-product-list';

/**
 * What may still be changed in the product tree (product-tree.feature): a folder's code, and a
 * product's code, naming and manual name — through `/products` for the plain-voiced `When`s, over
 * the API for every «تلاش …». A product in use, or a folder above one, is the System Admin's
 * correction: `product-tree-correction.ts`.
 */

// ---------------------------------------------------------------------------------------------
// The browser

/** The folder's code dialog has answered: it closed, or shows its alert, or — with a product in use
 * below the folder — the correction confirmation is stacked over it, detected by presence, since
 * while it animates in it is not yet visible itself. */
const WaitForTheFolderCodeDialogToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the folder code dialog to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        if (
          (await isInThePage(actor, CorrectionConfirmationDialog.dialog())) ||
          !(await isInThePage(actor, ProductTreePage.folderCodeDialog())) ||
          (await theOpenDialogShowsAnAlert(actor))
        ) {
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw theDialogWasNotAnswered('folder code dialog');
    },
  );

const isInThePage = async (
  actor: AnswersQuestions,
  element: ReturnType<typeof ProductTreePage.folderCodeDialog>,
): Promise<boolean> => (await actor.answer(element)).isPresent();

/** The folder's «ویرایش کد», the code typed, saved, and the answer waited for. */
export const SubmitTheCodeOfFolder = (path: string, code: string): Task =>
  Task.where(
    d`#actor submits code "${code}" for folder "${path}"`,
    OpenTheCodeDialogOfFolder(path),
    Enter.theValue(code).into(ProductTreePage.folderCodeField()),
    Click.on(ProductTreePage.folderSubmitButton()),
    WaitForTheFolderCodeDialogToBeAnswered(),
  );

export const ChangeTheCodeOfFolder = {
  /** «… کد پوشه «…» را به «…» تغییر می دهد» — accepted, so the dialog closes; or, with a product in
   * use below the folder, asked to be confirmed, which the next step answers. */
  using: (path: string, code: string): Task =>
    Task.where(
      d`#actor changes the code of folder "${path}" to "${code}"`,
      SubmitTheCodeOfFolder(path, code),
      Check.whether(CorrectionConfirmationDialog.dialog(), isPresent())
        .andIfSo()
        .otherwise(WaitUntil(ProductTreePage.folderCodeDialog(), isGone())),
    ),
};

/** The open product form saved: accepted, so it closes. */
const SaveTheOpenProductForm = (): Task =>
  Task.where(
    '#actor saves the open product form',
    Click.on(ProductsPage.submitButton()),
    WaitForTheProductFormToBeAnswered(),
    WaitUntil(ProductsPage.submitButton(), isGone()),
  );

export const ChangeTheCodeOfProduct = {
  /** «… کد محصول «…» را به «…» تغییر می دهد» */
  using: (name: string, code: string): Task =>
    Task.where(
      d`#actor changes the code of product "${name}" to "${code}"`,
      OpenEditProductForm(name),
      Enter.theValue(code).into(ProductsPage.codeField()),
      SaveTheOpenProductForm(),
    ),
};

export const RenameProduct = {
  /** «… نام محصول «…» را به «…» تغییر می دهد» — a manually named product's name alone («کد» left as
   * it opened), accepted: the form closes. */
  using: (name: string, newName: string): Task =>
    Task.where(
      d`#actor renames product "${name}" to "${newName}"`,
      EditProduct.using(name, { name: newName }),
      WaitUntil(ProductsPage.submitButton(), isGone()),
    ),
};

export const ChangeTheNamingOfProduct = {
  /** «… نام محصول «…» را به نام دستی «…» تغییر می دهد» */
  toManual: (name: string, manualName: string): Task =>
    Task.where(
      d`#actor names product "${name}" manually "${manualName}"`,
      OpenEditProductForm(name),
      ChooseProductNaming('manual'),
      Enter.theValue(manualName).into(ProductsPage.nameField()),
      SaveTheOpenProductForm(),
    ),

  /** «… نام محصول «…» را به نام گذاری خودکار تغییر می دهد» */
  toAutomatic: (name: string): Task =>
    Task.where(
      d`#actor names product "${name}" automatically`,
      OpenEditProductForm(name),
      ChooseProductNaming('automatic'),
      SaveTheOpenProductForm(),
    ),
};

// ---------------------------------------------------------------------------------------------
// The «تلاش …» attempts — over the API. Ids are looked up as یاشار first: the refused roles may
// not read the tree. The actor's last response is the attempt's own.

/** `PATCH products/:id` with the changes alone: what is not named stays as it is. */
export const PatchTheProduct = (
  name: string,
  description: string,
  changes: object,
): Interaction =>
  Interaction.where(description, async (actor) => {
    const product = (
      await readAsTheSystemAdmin<ProductSummary[]>('products')
    ).find((candidate) => isTheProductNamed(candidate, name));
    if (!product) {
      throw new Error(`No product named "${name}" is registered.`);
    }
    await Send.a(
      PatchRequest.to(`products/${product.id}`).with(changes),
    ).performAs(actor);
  });

export const AttemptToChangeTreeProduct = {
  /** «… تلاش می کند کد محصول «…» را به «…» تغییر دهد» */
  code: (name: string, code: string): Interaction =>
    PatchTheProduct(
      name,
      `#actor attempts to change the code of product "${name}" to "${code}" (via API)`,
      { code },
    ),

  /** «… تلاش می کند نام محصول «…» را به نام دستی «…» تغییر دهد» */
  manualName: (name: string, manualName: string): Interaction =>
    PatchTheProduct(
      name,
      `#actor attempts to name product "${name}" manually "${manualName}" (via API)`,
      { naming: 'manual', name: manualName },
    ),

  /** The same, «… و اعمال آن را تایید کند» — the System Admin's correction, confirmed. */
  manualNameWithTheCorrectionApplied: (
    name: string,
    manualName: string,
  ): Interaction =>
    PatchTheProduct(
      name,
      `#actor attempts to correct product "${name}" to the manual name "${manualName}" (via API)`,
      withTheCorrectionApplied({ naming: 'manual', name: manualName }),
    ),
};

/** `PATCH product-folders/:id` — «… تلاش می کند کد پوشه «…» را به «…» تغییر دهد» */
export const AttemptToChangeTheCodeOfFolder = (
  path: string,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor attempts to change the code of folder "${path}" to "${code}" (via API)`,
    async (actor) => {
      const folder = theFolderAt(
        await readAsTheSystemAdmin<ProductFolderSummary[]>('product-folders'),
        path,
      );
      await Send.a(
        PatchRequest.to(`product-folders/${folder.id}`).with({ code }),
      ).performAs(actor);
    },
  );
