import {
  Check,
  d,
  Interaction,
  notes,
  Question,
  Task,
} from '@serenity-js/core';
import { includes, isPresent, not } from '@serenity-js/assertions';
import {
  Click,
  Enter,
  isSelected,
  isVisible,
  Navigate,
  Text,
} from '@serenity-js/web';
import { ChooseFromSelect } from '../common/choose-from-select';
import { isGone } from '../common/is-gone';
import { AuthNotes, LogIn } from '../common/login';
import {
  behindTheScenesAsTheSystemAdmin,
  readAsTheSystemAdmin,
} from '../common/observer';
import { withLatinDigits } from '../common/persian-digits';
import { PersonaCredentialsNotes } from '../common/personas';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { taskDependingOn } from '../common/task-depending-on';
import {
  OrderSection,
  ProductClassificationPage as Page,
} from '../ui/product-classification-page';
import {
  ProductAttributeSummary,
  ProductFamilySummary,
  readAttributes,
  readFamilies,
  theBranchAt,
  theFamilyNamed,
  theListFor,
} from './product-classification-records';
import { readProducts } from './product-folder-records';
import { isTheProductNamed, segmentsOf } from './product-path';
import { ProductSummary } from './view-product-list';

/**
 * product-classification.feature's plain-voiced `When`s: the families, attributes and allowed values
 * changed on `/product-classification` by the System Admin or the factory manager. Each ends only
 * once the system holds the change (read over the API as the System Admin), or — where the next step
 * answers it — once the confirmation is open, so no `When` passes over a save that was refused.
 */

export const LocateTheClassificationPage = (): Task =>
  Task.where(
    '#actor locates the product classification page',
    LogIn.using(
      notes<AuthNotes>().get('username'),
      notes<PersonaCredentialsNotes>().get('password'),
    ),
    Navigate.to('/product-classification'),
    WaitUntil(Page.heading(), isVisible()),
  );

const OpenTheFamily = (family: string): Task =>
  Task.where(
    d`#actor opens the page of family "${family}"`,
    LocateTheClassificationPage(),
    WaitUntil(Page.familyLink(family), isPresent()),
    Click.on(Page.familyLink(family)),
    WaitUntil(Page.orderSection('ترتیب در درخت'), isPresent()),
  );

// ---------------------------------------------------------------------------------------------
// The answer to a save

interface TheClassification {
  products: ProductSummary[];
  families: ProductFamilySummary[];
  attributes: ProductAttributeSummary[];
}

const SAVE_TIMEOUT_MS = 10_000;

/** Waits until the system holds what was just saved — the proof the save was accepted. */
const WaitUntilTheSystemHolds = (
  what: string,
  isHeld: (classification: TheClassification) => boolean,
): Interaction =>
  Interaction.where(d`#actor waits until the system holds ${what}`, () =>
    behindTheScenesAsTheSystemAdmin(async (admin) => {
      const deadline = Date.now() + SAVE_TIMEOUT_MS;
      do {
        if (
          isHeld({
            products: await readProducts(admin),
            families: await readFamilies(admin),
            attributes: await readAttributes(admin),
          })
        ) {
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw new Error(
        `The change was not saved within ${SAVE_TIMEOUT_MS / 1_000} s: the system does not hold ${what}.`,
      );
    }),
  );

const attributesOf = (
  { families }: TheClassification,
  family: string,
): string[] =>
  families
    .find(({ name }) => name === family)
    ?.attributes.map(({ name }) => name) ?? [];

const areTheSame = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((name, at) => name === b[at]);

const valueIsNamed = (name: string) => (classification: TheClassification) =>
  classification.attributes.some(({ values }) =>
    values.some((value) => value.name === withLatinDigits(name)),
  );

/** After a confirmation given by a `Then` («اگر تایید کند، …»): it may close before the save is in. */
export const WaitUntilAProductIsNamed = (fullName: string): Interaction =>
  WaitUntilTheSystemHolds(`a product named "${fullName}"`, ({ products }) =>
    products.some((product) => isTheProductNamed(product, fullName)),
  );

// ---------------------------------------------------------------------------------------------
// The confirmation «تایید تغییر محصولات»

export const ConfirmTheChange = (): Task =>
  Task.where(
    '#actor confirms the change of the products',
    WaitUntil(Page.changeConfirmation(), isVisible()),
    Click.on(Page.confirmChangeButton()),
    WaitUntil(Page.changeConfirmation(), isGone()),
  );

/** «اما اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند» — said of a correction in the product
 * tree and of a change in the classification, each with its own confirmation. */
export const DeclineTheChange = (): Task =>
  Task.where(
    '#actor declines applying the change',
    WaitUntil(Page.anyConfirmation(), isVisible()),
    Click.on(Page.declineButton()),
    WaitUntil(Page.anyConfirmation(), isGone()),
  );

const asOneLine = (text: string): string => text.replace(/[\s‌]+/g, ' ').trim();

/** «پیش از تایید به او گفته شود که نام محصول «…» تغییر می کند» — the open confirmation lists the
 * products that change, by the name they have now. */
export const EnsureToldTheNameOfTheProductChanges = (fullName: string): Task =>
  Task.where(
    d`#actor ensures they are told the name of "${fullName}" changes`,
    WaitUntil(Page.changeConfirmation(), isVisible()),
    WaitUntil(
      Question.about('what the confirmation says', async (actor) =>
        asOneLine(await actor.answer(Text.of(Page.changeConfirmation()))),
      ),
      includes(fullName),
    ),
  );

// ---------------------------------------------------------------------------------------------
// The changes

/** «… خانواده «…» را با ویژگی های «…» تعریف می کند» */
export const DefineProductFamily = (name: string, attributes: string[]): Task =>
  Task.where(
    d`#actor defines product family "${name}" of ${attributes}`,
    LocateTheClassificationPage(),
    // Drawn once both lists are loaded.
    WaitUntil(Page.newFamilyButton(), isVisible()),
    Click.on(Page.newFamilyButton()),
    WaitUntil(Page.familyNameField(), isPresent()),
    Enter.theValue(name).into(Page.familyNameField()),
    ...attributes.map((attribute) =>
      ChooseFromSelect(Page.addAttributeSelect(), attribute),
    ),
    Click.on(Page.saveButton()),
    WaitUntilTheSystemHolds(
      `family "${name}" of ${attributes.join('، ')}`,
      (classification) =>
        areTheSame(attributesOf(classification, name), attributes),
    ),
  );

export const RenameAttributeValue = {
  /** «… نام مقدار «…» را به «…» تغییر می دهد» — products are affected, so it stops at the
   * confirmation, which the next step answers. */
  leavingTheConfirmationOpen: (value: string, newName: string): Task =>
    Task.where(
      d`#actor renames value "${value}" to "${newName}" and is asked to confirm it`,
      LocateTheClassificationPage(),
      // Present, not visible: it may be below the fold, where `isVisible()` never passes.
      WaitUntil(Page.renameValueButton(value), isPresent()),
      Click.on(Page.renameValueButton(value)),
      WaitUntil(Page.valueNameField(), isPresent()),
      Enter.theValue(newName).into(Page.valueNameField()),
      Click.on(Page.saveButton()),
      WaitUntil(Page.changeConfirmation(), isVisible()),
    ),

  /** «… و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند» */
  using: (value: string, newName: string): Task =>
    Task.where(
      d`#actor renames value "${value}" to "${newName}"`,
      RenameAttributeValue.leavingTheConfirmationOpen(value, newName),
      ConfirmTheChange(),
      WaitUntilTheSystemHolds(
        `a value named "${newName}"`,
        valueIsNamed(newName),
      ),
    ),
};

/** `order` with `first` and `second` in each other's place. */
export const swapped = (
  order: string[],
  first: string,
  second: string,
): string[] => {
  if (!order.includes(first) || !order.includes(second)) {
    throw new Error(`${order.join('، ')} lacks ${first} or ${second}.`);
  }
  return order.map((item) =>
    item === first ? second : item === second ? first : item,
  );
};

/** The attributes to move up, one step each, that turn `from` into `to`. */
const movesUpBetween = (from: string[], to: string[]): string[] => {
  const order = [...from];
  return to.flatMap((attribute, target) => {
    const at = order.indexOf(attribute);
    order.splice(at, 1);
    order.splice(target, 0, attribute);
    return Array.from({ length: at - target }, () => attribute);
  });
};

const TREE_ORDER: OrderSection = 'ترتیب در درخت';

/** «… جای «…» و «…» را در درخت «…» عوض می کند و اعمال آن … را تایید می کند» */
export const SwapTheAttributesInTheTree = (
  family: string,
  first: string,
  second: string,
): Task =>
  taskDependingOn(
    `#actor swaps "${first}" and "${second}" in the tree of "${family}"`,
    Question.about(`the tree order of "${family}"`, () =>
      behindTheScenesAsTheSystemAdmin(async (admin) =>
        (await theFamilyNamed(admin, family)).attributes.map(
          ({ name }) => name,
        ),
      ),
    ),
    (order) => {
      const newOrder = swapped(order, first, second);
      return [
        OpenTheFamily(family),
        ...movesUpBetween(order, newOrder).map((attribute) =>
          Click.on(Page.moveUpButton(TREE_ORDER, attribute)),
        ),
        Click.on(Page.saveOrderButton(TREE_ORDER)),
        ConfirmTheChange(),
        WaitUntilTheSystemHolds(
          `"${family}" in the order ${newOrder.join('، ')}`,
          (classification) =>
            areTheSame(attributesOf(classification, family), newOrder),
        ),
      ];
    },
  );

/** What «… ویژگی «…» را پس از «…» به «…» اضافه می کند و مقدار آن را برای … تعیین می کند» says. */
export interface AttributeToAdd {
  family: string;
  attribute: string;
  after: string;
  /** Given to every product of the family. */
  value: string;
}

/** The value is the one allowed, kept out of the automatic names: the step says only where the
 * products end up. Their path changes, so it is confirmed. */
export const AddTheAttributeToTheFamily = ({
  family,
  attribute,
  after,
  value,
}: AttributeToAdd): Task =>
  taskDependingOn(
    `#actor adds "${attribute}" to family "${family}" after "${after}"`,
    Question.about(`the products of "${family}"`, async () =>
      (await readAsTheSystemAdmin<ProductSummary[]>('products'))
        .filter(({ familyName }) => familyName === family)
        .map(({ fullName }) => fullName),
    ),
    (products) => [
      OpenTheFamily(family),
      Click.on(Page.addAttributeButton()),
      ChooseFromSelect(Page.attributeToAddSelect(), attribute),
      ChooseFromSelect(Page.placeInTheTreeSelect(), `پس از ${after}`),
      WaitUntil(Page.allowedValueCheckbox(value), isPresent()),
      Check.whether(
        Page.allowedValueCheckbox(value),
        not(isSelected()),
      ).andIfSo(Click.on(Page.allowedValueCheckbox(value))),
      WaitUntil(Page.allowedValueCheckbox(value), isSelected()),
      WaitUntil(Page.shownInNameCheckbox(value), isPresent()),
      Check.whether(Page.shownInNameCheckbox(value), isSelected()).andIfSo(
        Click.on(Page.shownInNameCheckbox(value)),
      ),
      WaitUntil(Page.shownInNameCheckbox(value), not(isSelected())),
      ...products.map((fullName) =>
        ChooseFromSelect(Page.productValueSelect(fullName), value),
      ),
      Click.on(Page.saveButton()),
      ConfirmTheChange(),
      WaitUntilTheSystemHolds(
        `"${attribute}" after "${after}" in "${family}"`,
        (classification) => {
          const order = attributesOf(classification, family);
          return (
            order.includes(attribute) &&
            order.indexOf(attribute) === order.indexOf(after) + 1
          );
        },
      ),
    ],
  );

/** «… ویژگی «…» را از «…» برمی دارد» — confirmed in the dialog the removal opens. */
export const RemoveTheAttributeFromTheFamily = (
  family: string,
  attribute: string,
): Task =>
  Task.where(
    d`#actor removes "${attribute}" from family "${family}"`,
    OpenTheFamily(family),
    Click.on(Page.removeAttributeButton(attribute)),
    WaitUntil(Page.removeAttributeConfirmation(), isVisible()),
    Click.on(Page.confirmRemoveAttributeButton()),
    // A refusal is said in the confirmation, which then stays open.
    WaitUntil(Page.removeAttributeConfirmation(), isGone()),
    WaitUntilTheSystemHolds(
      `"${family}" without "${attribute}"`,
      (classification) =>
        !attributesOf(classification, family).includes(attribute),
    ),
  );

/** «… مقدار «0.45» را از شاخه «کابل شبکه › مس» حذف می کند» — of the attribute that follows the
 * branch. */
export const RemoveTheValueFromTheBranch = (
  value: string,
  branchPath: string,
): Task =>
  taskDependingOn(
    `#actor removes value "${value}" from branch "${branchPath}"`,
    Question.about(`branch "${branchPath}"`, () =>
      behindTheScenesAsTheSystemAdmin((admin) =>
        theBranchAt(admin, branchPath),
      ),
    ),
    ({ family, valueIds, nextAttribute }) => {
      const [, ...branch] = segmentsOf(branchPath);
      return [
        OpenTheFamily(family.name),
        WaitUntil(Page.allowedValuesSection(), isPresent()),
        ChooseFromSelect(
          Page.listAttributeSelect(),
          family.attributes[nextAttribute].name,
        ),
        // A branch is offered without the family's name: «مس › 0.52».
        ChooseFromSelect(
          Page.listBranchSelect(),
          branch.length === 0 ? 'همه شاخه‌ها' : branch.join(' › '),
        ),
        WaitUntil(Page.listedValueCheckbox(value), isSelected()),
        Click.on(Page.listedValueCheckbox(value)),
        WaitUntil(Page.listedValueCheckbox(value), not(isSelected())),
        Click.on(Page.saveAllowedValuesButton()),
        WaitUntilTheSystemHolds(
          `branch "${branchPath}" without "${value}"`,
          ({ families }) => {
            const now = families.find(({ id }) => id === family.id);
            const list = now && theListFor(now, nextAttribute, valueIds);
            return !!list && !list.values.some(({ name }) => name === value);
          },
        ),
      ];
    },
  );
