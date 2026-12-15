import {
  AnswersQuestions,
  d,
  Interaction,
  Question,
  Task,
  UsesAbilities,
} from '@serenity-js/core';
import { Ensure, equals, includes } from '@serenity-js/assertions';
import {
  DeleteRequest,
  PatchRequest,
  PostRequest,
  Send,
} from '@serenity-js/rest';
import { Click, Enter, isVisible, Text } from '@serenity-js/web';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { readAsTheSystemAdmin } from '../common/observer';
import {
  theDialogWasNotAnswered,
  theOpenDialogShowsAnAlert,
} from '../common/dialog-answer';
import { withLatinDigits } from '../common/persian-digits';
import { EnsureProblemDetail } from '../common/problem-detail';
import { EnsureToldTheRecordHasDependents } from '../common/record-dependents';
import { CorrectionConfirmationDialog } from '../ui/correction-confirmation-dialog';
import { ProductTreePage } from '../ui/product-tree-page';
import { freshFolderName } from './product-details';
import {
  folderAt,
  folderIdAt,
  foldersBelow,
  ProductFolderSummary,
  Reader,
  readFolders,
  theFolderAt,
  theFolderIdAt,
} from './product-folder-records';
import { ownNameOf, pathOf, segmentsOf } from './product-path';
import {
  ChooseTheFolderIn,
  ChooseTreeNodeAction,
  LocateProductsPage,
} from './products-form';
import {
  aimTheAttemptAt,
  productAt,
  theFoldersNotedBeforeTheAttempt,
} from './product-tree';
import { ProductSummary } from './view-product-list';

/**
 * The product tree's folders (product-tree.feature): registered, renamed / re-coded, moved and
 * deleted — through `/products` for the plain-voiced `When`s (the toolbar's «پوشه جدید», a node
 * menu's «پوشه جدید در اینجا» / «ویرایش» / «انتقال» / «حذف»), over the API for every «تلاش …»
 * (`POST product-folders`, `PATCH product-folders/:id`, `POST product-folders/:id/move`, `DELETE
 * product-folders/:id`). Facts read the API.
 */

export interface FolderChanges {
  name?: string;
  code?: string;
}

// ---------------------------------------------------------------------------------------------
// The browser

/**
 * The folder dialog (or the move dialog) has answered: it closed, or shows its alert, or — a folder
 * in use edited by the System Admin — the correction confirmation (issue #110) is stacked over it.
 * "Closed" is `dialogIsOpen` turning false; the confirmation is detected by presence, since while it
 * animates in it covers the dialog beneath without yet being visible itself
 * (`common/correction-confirmation.ts#ConfirmTheCorrectionIfAsked`).
 */
const WaitForTheTreeDialogToBeAnswered = (
  what: string,
  dialogIsOpen: (actor: AnswersQuestions & UsesAbilities) => Promise<boolean>,
): Interaction =>
  Interaction.where(
    `#actor waits for the ${what} to be answered`,
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        const confirmation = await actor.answer(
          CorrectionConfirmationDialog.dialog(),
        );
        if (await confirmation.isPresent()) {
          return;
        }
        if (
          !(await dialogIsOpen(actor)) ||
          (await theOpenDialogShowsAnAlert(actor))
        ) {
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw theDialogWasNotAnswered(what);
    },
  );

export const WaitForTheFolderDialogToBeAnswered = (): Interaction =>
  WaitForTheTreeDialogToBeAnswered('folder dialog', async (actor) =>
    (await actor.answer(ProductTreePage.folderNameField())).isPresent(),
  );

export const WaitForTheMoveDialogToBeAnswered = (name: string): Interaction =>
  WaitForTheTreeDialogToBeAnswered(`move dialog of "${name}"`, async (actor) =>
    (await actor.answer(ProductTreePage.moveDialog(name))).isPresent(),
  );

/** Opens the folder dialog to register a folder in `parentPath` — the toolbar's «پوشه جدید» at the
 * root, the parent node's «پوشه جدید در اینجا» elsewhere. */
const OpenTheNewFolderDialogIn = (parentPath: string): Task =>
  Task.where(
    d`#actor opens the new folder dialog in "${parentPath}"`,
    LocateProductsPage(),
    ...(segmentsOf(parentPath).length === 0
      ? [
          WaitUntil(ProductTreePage.newFolderButton(), isVisible()),
          Click.on(ProductTreePage.newFolderButton()),
        ]
      : [ChooseTreeNodeAction(parentPath, 'new-folder-here')]),
    WaitUntil(ProductTreePage.folderNameField(), isVisible()),
  );

export const RegisterFolder = {
  /** «… پوشه «X» را در پوشه «A › B» / در ریشه درخت ثبت می کند» — the dialog asks for a name only
   * (issue #148), and closes once the folder is registered. */
  using: (parentPath: string, name: string): Task =>
    Task.where(
      d`#actor registers folder "${name}" in "${parentPath}"`,
      OpenTheNewFolderDialogIn(parentPath),
      Enter.theValue(name).into(ProductTreePage.folderNameField()),
      Click.on(ProductTreePage.folderSubmitButton()),
      WaitForTheFolderDialogToBeAnswered(),
      WaitUntil(ProductTreePage.folderDialog(), isGone()),
    ),
};

/** The folder node's «ویرایش», its name and code changed, «ثبت» — answered, or followed by the
 * correction confirmation for the System Admin. */
export const EditFolder = {
  using: (path: string, changes: FolderChanges): Task =>
    Task.where(
      d`#actor edits folder "${path}"`,
      LocateProductsPage(),
      ChooseTreeNodeAction(path, 'edit'),
      WaitUntil(ProductTreePage.folderNameField(), isVisible()),
      ...(changes.name === undefined
        ? []
        : [
            Enter.theValue(changes.name).into(
              ProductTreePage.folderNameField(),
            ),
          ]),
      ...(changes.code === undefined
        ? []
        : [
            Enter.theValue(changes.code).into(
              ProductTreePage.folderCodeField(),
            ),
          ]),
      Click.on(ProductTreePage.folderSubmitButton()),
      WaitForTheFolderDialogToBeAnswered(),
    ),
};

/** «… کد پوشه «…» را به «…» تغییر می دهد» — accepted: the dialog closes. */
export const ChangeTheCodeOfFolder = {
  using: (path: string, code: string): Task =>
    Task.where(
      d`#actor changes the code of folder "${path}" to "${code}"`,
      EditFolder.using(path, { code }),
      WaitUntil(ProductTreePage.folderDialog(), isGone()),
    ),
};

/** A node's «انتقال», the destination chosen in «مقصد» (the empty path is «ریشه»), «انتقال». */
export const MoveTreeNode = (path: string, destinationPath: string): Task => {
  const name = ownNameOf(path);
  return Task.where(
    d`#actor moves "${path}" to "${destinationPath}"`,
    LocateProductsPage(),
    ChooseTreeNodeAction(path, 'move'),
    WaitUntil(ProductTreePage.destinationField(name), isVisible()),
    ChooseTheFolderIn(ProductTreePage.destinationField(name), destinationPath),
    Click.on(ProductTreePage.moveSubmitButton(name)),
    WaitForTheMoveDialogToBeAnswered(name),
  );
};

export const MoveFolder = {
  /** «… پوشه «…» را به پوشه «…» منتقل می کند» — accepted: the dialog closes. */
  using: (path: string, destinationPath: string): Task =>
    Task.where(
      d`#actor moves folder "${path}" to "${destinationPath}"`,
      MoveTreeNode(path, destinationPath),
      WaitUntil(ProductTreePage.moveDialog(ownNameOf(path)), isGone()),
    ),
};

/** «… حذف پوشه «…» را انتخاب می کند» — the node's «حذف», then the confirmation stating the count. */
export const ChooseToDeleteFolder = (path: string): Task =>
  Task.where(
    d`#actor chooses to delete folder "${path}"`,
    LocateProductsPage(),
    ChooseTreeNodeAction(path, 'delete'),
    WaitUntil(ProductTreePage.folderDeletionConfirmation(), isVisible()),
  );

/** «به او گفته شود که N پوشه حذف خواهند شد» — read off the confirmation, digits made Latin. */
export const EnsureToldHowManyFoldersWillBeDeleted = (count: number): Task =>
  Task.where(
    d`#actor ensures they were told ${count} folders will be deleted`,
    WaitUntil(
      Question.about(
        'what the folder deletion confirmation says',
        async (actor) =>
          withLatinDigits(
            await actor.answer(
              Text.of(ProductTreePage.folderDeletionConfirmation()),
            ),
          ).replace(/[\s‌]+/g, ' '),
      ),
      // The frontend words a single folder in the singular («۱ پوشه حذف خواهد شد»).
      includes(`${count} پوشه حذف ${count === 1 ? 'خواهد' : 'خواهند'} شد`),
    ),
  );

export const ConfirmTheFolderDeletion = (): Task =>
  Task.where(
    '#actor confirms the folder deletion',
    Click.on(ProductTreePage.confirmFolderDeletionButton()),
    WaitUntil(ProductTreePage.folderDeletionConfirmation(), isGone()),
  );

export const CancelTheFolderDeletion = (): Task =>
  Task.where(
    '#actor cancels the folder deletion',
    Click.on(ProductTreePage.cancelFolderDeletionButton()),
    WaitUntil(ProductTreePage.folderDeletionConfirmation(), isGone()),
  );

// ---------------------------------------------------------------------------------------------
// The «تلاش …» attempts — over the API. Ids are looked up as یاشار first: the refused roles may
// not read the tree. The actor's last response is the attempt's own.

const theFoldersAsTheSystemAdmin = () =>
  readAsTheSystemAdmin<ProductFolderSummary[]>('product-folders');

export const AttemptToRegisterFolder = {
  /** `POST product-folders` in the folder at `parentPath` (null at the root). */
  in: (parentPath: string, name: string): Interaction =>
    Interaction.where(
      d`#actor attempts to register folder "${name}" in "${parentPath}" (via API)`,
      async (actor) => {
        const parentId =
          segmentsOf(parentPath).length === 0
            ? null
            : theFolderIdAt(await theFoldersAsTheSystemAdmin(), parentPath);
        aimTheAttemptAt(parentId);
        await Send.a(
          PostRequest.to('product-folders').with({ parentId, name }),
        ).performAs(actor);
      },
    ),

  /** `POST product-folders` naming a product as its parent. */
  underProduct: (productPath: string): Interaction =>
    Interaction.where(
      d`#actor attempts to register a folder under product "${productPath}" (via API)`,
      async (actor) => {
        const product = productAt(
          await readAsTheSystemAdmin<ProductSummary[]>('products'),
          await theFoldersAsTheSystemAdmin(),
          productPath,
        );
        if (!product) {
          throw new Error(`No product is registered at "${productPath}".`);
        }
        await Send.a(
          PostRequest.to('product-folders').with({
            parentId: product.id,
            name: freshFolderName(),
          }),
        ).performAs(actor);
      },
    ),
};

/** `PATCH product-folders/:id` — «… تلاش می کند نام / کد پوشه «…» را به «…» تغییر دهد»: the
 * name (always required) and, only when it is what changes, the code. */
export const AttemptToEditFolder = (
  path: string,
  changes: FolderChanges,
): Interaction =>
  Interaction.where(
    d`#actor attempts to edit folder "${path}" to ${changes} (via API)`,
    async (actor) => {
      const folder = theFolderAt(await theFoldersAsTheSystemAdmin(), path);
      await Send.a(
        PatchRequest.to(`product-folders/${folder.id}`).with({
          name: changes.name ?? folder.name,
          ...(changes.code === undefined ? {} : { code: changes.code }),
        }),
      ).performAs(actor);
    },
  );

/** `POST product-folders/:id/move` */
export const AttemptToMoveFolder = (
  path: string,
  destinationPath: string,
): Interaction =>
  Interaction.where(
    d`#actor attempts to move folder "${path}" to "${destinationPath}" (via API)`,
    async (actor) => {
      const folders = await theFoldersAsTheSystemAdmin();
      const folder = theFolderAt(folders, path);
      const parentId = theFolderIdAt(folders, destinationPath);
      aimTheAttemptAt(parentId);
      await Send.a(
        PostRequest.to(`product-folders/${folder.id}/move`).with({ parentId }),
      ).performAs(actor);
    },
  );

/** `DELETE product-folders/:id` */
export const AttemptToDeleteFolder = (path: string): Interaction =>
  Interaction.where(
    d`#actor attempts to delete folder "${path}" (via API)`,
    async (actor) => {
      const folder = theFolderAt(await theFoldersAsTheSystemAdmin(), path);
      await Send.a(DeleteRequest.to(`product-folders/${folder.id}`)).performAs(
        actor,
      );
    },
  );

// ---------------------------------------------------------------------------------------------
// Facts

const foldersNoted = new Map<string, ProductFolderSummary>();

/** Run before every scenario: no folder noted outlives it. */
export const forgetTheNotedFolders = (): void => foldersNoted.clear();

/** The folder at `path` as it stands — what «پوشه … تغییر نکرده باشد» compares with. */
export const NoteTheFolder = (path: string): Interaction =>
  Interaction.where(d`#actor notes folder "${path}"`, async (actor) => {
    foldersNoted.set(path, theFolderAt(await readFolders(actor), path));
  });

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

/** «پوشه «…» تغییر نکرده باشد» — under its id, exactly as noted before the attempt. */
export const EnsureFolderIsUnchangedSinceNoted = (path: string): Interaction =>
  Interaction.where(
    d`#actor ensures folder "${path}" is unchanged`,
    async (actor) => {
      const noted = foldersNoted.get(path);
      if (!noted) {
        throw new Error(
          `Folder "${path}" was not noted before the attempt this step judges — expected the ` +
            "attempt's step to note it first.",
        );
      }
      const now = (await readFolders(actor)).find(
        (folder) => folder.id === noted.id,
      );
      await ensuring<ProductFolderSummary | undefined>(
        actor,
        d`folder "${path}" (${noted.id})`,
        now,
        noted,
      );
    },
  );

/** «پوشه «A › X» همچنان در پوشه «A» باشد» — still there, with that parent. The empty
 * `parentPath` is the root: «پوشه «X» همچنان در ریشه درخت باشد». */
export const EnsureFolderIsStillIn = (
  path: string,
  parentPath: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures folder "${path}" is still in "${parentPath}"`,
    async (actor) => {
      const folders = await readFolders(actor);
      const folder = folderAt(folders, path);
      const parentId = folderIdAt(folders, parentPath);
      await ensuring(
        actor,
        d`whether folder "${path}" is still in "${parentPath}"`,
        folder !== undefined &&
          parentId !== undefined &&
          (folder.parentId ?? null) === parentId,
        true,
      );
    },
  );

/** «اگر حذف را تایید کند، پوشه «…» و تمام زیرپوشه های آن حذف شده باشند» — none of the folders
 * the subtree held when the deletion was chosen is left. */
export const EnsureFolderAndItsSubfoldersAreGone = (
  path: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures folder "${path}" and every folder below it are gone`,
    async (actor) => {
      const before = theFoldersNotedBeforeTheAttempt();
      const folder = theFolderAt(before, path);
      const subtree = new Set(
        [folder, ...foldersBelow(before, folder.id)].map(({ id }) => id),
      );
      await ensuring(
        actor,
        d`the folders of "${path}" still registered`,
        (await readFolders(actor))
          .filter(({ id }) => subtree.has(id))
          .map(({ fullName }) => fullName),
        [],
      );
    },
  );

/** «هیچ پوشه ای از مسیر «A › B › C» حذف نشده باشد» — every folder along it is still there. */
export const EnsureNoFolderOfThePathWasDeleted = (path: string): Interaction =>
  Interaction.where(
    d`#actor ensures no folder of "${path}" was deleted`,
    async (actor) => {
      const folders = await readFolders(actor);
      const segments = segmentsOf(path);
      await ensuring(
        actor,
        d`the folders of "${path}" missing`,
        segments
          .map((_, index) => pathOf(segments.slice(0, index + 1)))
          .filter((prefix) => folderAt(folders, prefix) === undefined),
        [],
      );
    },
  );

/** «پیغام خطای عدم امکان انتقال پوشه به زیرمجموعه خودش …» */
export const EnsureToldAFolderCannotMoveIntoItself = (): Task =>
  EnsureProblemDetail(409, 'product-folder-move-into-itself');

/** «به او گفته شود که محصول «…» زیر این پوشه در N روش تولید «…» استفاده شده است» — issue #94's 409
 * for a folder in use: the product below it, and the MIs using that. */
export const EnsureToldTheFolderHoldsAProductInUse = (
  productFullName: string,
  count: number,
  miCode: string,
): Task =>
  Task.where(
    d`#actor ensures they were told product "${productFullName}" below the folder is used in ${count} MI "${miCode}"`,
    EnsureToldTheRecordHasDependents.viaApi({
      kind: 'product-in-use',
      name: productFullName,
    }),
    EnsureToldTheRecordHasDependents.viaApi({
      kind: 'manufacturing-instruction',
      count,
      name: miCode,
    }),
  );

/** «به او گفته شود که محصول «…» زیر این پوشه ثبت شده است» — the 409 for deleting a folder with a
 * product below it. */
export const EnsureToldTheFolderHoldsAProduct = (
  productFullName: string,
): Task =>
  EnsureToldTheRecordHasDependents.viaApi({
    kind: 'product',
    name: productFullName,
  });
