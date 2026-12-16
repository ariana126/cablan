import {
  AnswersQuestions,
  Check,
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { equals, isGreaterThan, isPresent } from '@serenity-js/assertions';
import {
  Attribute,
  Click,
  isVisible,
  PageElement,
  Text,
} from '@serenity-js/web';
import { isGone } from '../common/is-gone';
import { readAsTheSystemAdmin } from '../common/observer';
import { fromRenderedNumber } from '../common/persian-digits';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { TextsAtOnce } from '../common/texts-at-once';
import { ProductTreePage } from '../ui/product-tree-page';
import { ProductFolderSummary, Reader } from './product-folder-records';
import { pathOf, segmentsOf } from './product-path';
import { LocateProductsPage } from './products-page-visit';

/**
 * The folder tree of `/products` (browsing-products.feature): opening folders, choosing one, reading
 * its count, its menu. Everything but `OpenTheCodeDialogOfFolder` happens on the page already open.
 *
 * A folder is reached by its path, opening the folders above it with their own buttons, which
 * changes neither the chosen branch nor the list.
 */

/** The shown folder at `path`, or `undefined` while it is not rendered. The tree lists its folders
 * top to bottom, each with its depth, so a path is followed by reading down. */
const theShownFolderAt = async (
  actor: AnswersQuestions,
  path: string,
): Promise<PageElement | undefined> => {
  const names = segmentsOf(path);
  let found = 0;
  for (const node of await actor.answer(ProductTreePage.folderNodes())) {
    const level = Number(await node.attribute('aria-level'));
    if (level <= found) {
      return undefined; // The branch followed so far ended without the next name.
    }
    if (
      level === found + 1 &&
      (await node.attribute('aria-label')) === names[found]
    ) {
      found += 1;
      if (found === names.length) {
        return node;
      }
    }
  }
  return undefined;
};

/** The same, waited for. */
const theFolderAt = async (
  actor: AnswersQuestions,
  path: string,
): Promise<PageElement> => {
  const deadline = Date.now() + 5_000;
  do {
    const node = await theShownFolderAt(actor, path);
    if (node) {
      return node;
    }
    await new Promise((resolve) => setTimeout(resolve, POLLING_INTERVAL_MS));
  } while (Date.now() < deadline);
  throw new Error(`The product tree does not show folder "${path}".`);
};

/** Whether the folder `node`, named `name`, is shown closed. Read at once, since its button is usually
 * absent and `isPresent()` would wait for it. */
const isClosed = async (
  actor: Reader,
  node: PageElement,
  name: string,
): Promise<boolean> =>
  (
    await actor.answer(
      TextsAtOnce(ProductTreePage.openFolderButton(node, name)),
    )
  ).length > 0;

/**
 * Opens the folder at `path` unless it is open, and waits until it is seen open. The click returns
 * before the page has redrawn: looked at again at once, the folder still reads as closed, and a
 * second click would close it or wait for a button that has gone. It is looked up by its path each
 * time, since its name may stand in other branches too.
 */
const openTheFolder = async (actor: Reader, path: string): Promise<void> => {
  const [name] = segmentsOf(path).slice(-1);
  const folder = await theFolderAt(actor, path);
  if (!(await isClosed(actor, folder, name))) {
    return;
  }
  await Click.on(ProductTreePage.openFolderButton(folder, name)).performAs(
    actor,
  );
  const deadline = Date.now() + 5_000;
  do {
    const shown = await theShownFolderAt(actor, path);
    if (shown && !(await isClosed(actor, shown, name))) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, POLLING_INTERVAL_MS));
  } while (Date.now() < deadline);
  throw new Error(
    `Folder "${path}" of the product tree did not open within 5 s of the click.`,
  );
};

/** The folder at `path`, every folder above it opened first. */
const revealed = async (actor: Reader, path: string): Promise<PageElement> => {
  const names = segmentsOf(path);
  for (const depth of names.slice(1).keys()) {
    await openTheFolder(actor, pathOf(names.slice(0, depth + 1)));
  }
  return theFolderAt(actor, path);
};

/** The tree may open hidden on a narrow screen. */
const ShowTheTree = (): Task =>
  Task.where(
    '#actor shows the product tree',
    WaitUntil(ProductTreePage.visibilityButton(), isVisible()),
    Check.whether(ProductTreePage.showButton(), isPresent()).andIfSo(
      Click.on(ProductTreePage.showButton()),
      WaitUntil(ProductTreePage.showButton(), isGone()),
    ),
  );

/** «شاخه «A › B» را در درخت محصولات انتخاب می کند» */
export const ChooseTheBranch = (path: string): Task =>
  Task.where(
    d`#actor chooses branch "${path}" in the product tree`,
    ShowTheTree(),
    Interaction.where(d`#actor clicks folder "${path}"`, async (actor) => {
      await Click.on(await revealed(actor, path)).performAs(actor);
    }),
    WaitUntil(
      Question.about(d`whether branch "${path}" is chosen`, async (actor) =>
        (await theShownFolderAt(actor, path))?.attribute('aria-selected'),
      ),
      equals<string | undefined>('true'),
    ),
  );

/** «بخش محصولات طبقه بندی نشده را باز می کند» */
export const ChooseTheUnclassifiedProducts = (): Task =>
  Task.where(
    '#actor chooses the unclassified products',
    ShowTheTree(),
    WaitUntil(ProductTreePage.unclassifiedButton(), isPresent()),
    Click.on(ProductTreePage.unclassifiedButton()),
    WaitUntil(
      Attribute.called('aria-current').of(ProductTreePage.unclassifiedButton()),
      equals('true'),
    ),
  );

/** «تعداد محصولات طبقه بندی نشده N باشد» */
export const EnsureTheUnclassifiedCountIs = (count: number): Task =>
  Task.where(
    d`#actor ensures ${count} products are unclassified`,
    WaitUntil(
      Question.about('the unclassified product count', async (actor) =>
        Number(
          fromRenderedNumber(
            await actor.answer(Text.of(ProductTreePage.unclassifiedCount())),
          ),
        ),
      ),
      equals(count),
    ),
  );

/** A folder as the tree shows it. */
export interface FolderWithCount {
  path: string;
  productCount: number;
}

const TheCountsOf = (paths: string[]): QuestionAdapter<FolderWithCount[]> =>
  Question.about(d`the product counts of ${paths}`, async (actor) => {
    const folders: FolderWithCount[] = [];
    for (const path of paths) {
      const node = await theShownFolderAt(actor, path);
      folders.push({
        path,
        productCount: node
          ? Number(
              fromRenderedNumber(
                await actor.answer(Text.of(ProductTreePage.countOf(node))),
              ),
            )
          : Number.NaN,
      });
    }
    return folders;
  });

/** «درخت محصولات پوشه های زیر را نشان دهد:» — each at its path, with its count. */
export const EnsureTheTreeShowsTheFolders = (
  folders: FolderWithCount[],
): Task => {
  const paths = folders.map(({ path }) => path);
  return Task.where(
    d`#actor ensures the product tree shows ${folders}`,
    ShowTheTree(),
    Interaction.where(
      d`#actor opens the tree down to ${paths}`,
      async (actor) => {
        for (const path of paths) {
          await revealed(actor, path);
        }
      },
    ),
    WaitUntil(TheCountsOf(paths), equals(folders)),
  );
};

/** The path of the first folder shown closed, or `undefined` once every one is open. */
const theFirstClosedFolder = async (
  actor: Reader,
): Promise<string | undefined> => {
  const names: string[] = [];
  for (const node of await actor.answer(ProductTreePage.folderNodes())) {
    const name = await node.attribute('aria-label');
    names.splice(Number(await node.attribute('aria-level')) - 1);
    names.push(name);
    if (await isClosed(actor, node, name)) {
      return pathOf(names);
    }
  }
  return undefined;
};

const OpenEveryFolder = (): Interaction =>
  Interaction.where('#actor opens every folder of the tree', async (actor) => {
    let closed = await theFirstClosedFolder(actor);
    while (closed !== undefined) {
      await openTheFolder(actor, closed);
      closed = await theFirstClosedFolder(actor);
    }
  });

const sorted = (names: string[]): string[] =>
  [...names].sort((a, b) => a.localeCompare(b));

/** «هیچ محصولی در درخت محصولات نباشد» — with every folder open, the tree's nodes are exactly the
 * system's folders. */
export const EnsureTheTreeHoldsFoldersOnly = (): Task =>
  Task.where(
    '#actor ensures the product tree holds folders only',
    ShowTheTree(),
    // A tree still loading has no closed folder either.
    WaitUntil(ProductTreePage.folderNodes().count(), isGreaterThan(0)),
    OpenEveryFolder(),
    WaitUntil(
      Question.about('the nodes of the product tree', async (actor) => {
        const names: string[] = [];
        for (const node of await actor.answer(ProductTreePage.folderNodes())) {
          names.push(await node.attribute('aria-label'));
        }
        return sorted(names);
      }),
      equals(
        Question.about("the system's folders", async () =>
          sorted(
            (
              await readAsTheSystemAdmin<ProductFolderSummary[]>(
                'product-folders',
              )
            ).map(({ name }) => name),
          ),
        ),
      ),
    ),
  );

/** The folder's «ویرایش کد», the one thing its menu offers, and to the System Admin only. */
export const OpenTheCodeDialogOfFolder = (path: string): Task =>
  Task.where(
    d`#actor opens the code dialog of folder "${path}"`,
    LocateProductsPage(),
    ShowTheTree(),
    Interaction.where(
      d`#actor opens the menu of folder "${path}"`,
      async (actor) => {
        const folder = await revealed(actor, path);
        const [name] = segmentsOf(path).slice(-1);
        await Click.on(
          ProductTreePage.folderMenuButton(folder, name),
        ).performAs(actor);
      },
    ),
    WaitUntil(ProductTreePage.editCodeMenuItem(), isVisible()),
    Click.on(ProductTreePage.editCodeMenuItem()),
    WaitUntil(ProductTreePage.folderCodeField(), isVisible()),
  );
