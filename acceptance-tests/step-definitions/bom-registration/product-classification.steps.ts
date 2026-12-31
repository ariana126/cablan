import { BeforeStep, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import {
  performAsAnObserverOtherThanTheActor as asAnObserver,
  performAsTheSystemAdmin as asTheSystemAdmin,
} from '../../screenplay/common/observer';
import { lastRefusalDoor } from '../../screenplay/common/refusal-door-context';
import { EnsureToldTheRecordIsUsedIn } from '../../screenplay/common/record-dependents';
import {
  AttemptThroughARemovedDoor,
  attemptOnTheProductTree as attempts,
  AttemptToChangeTheClassification,
  AttemptToRegisterProductInFamily,
  EnsureBothProductsShareTheValue,
  EnsureNoProductIsIn,
  EnsureTheBranchAllowsExactly,
  EnsureTheBranchStillAllows,
  EnsureTheClassificationIsUnchanged,
  EnsureTheFamilyHasAttributes,
  EnsureTheFamilyIsRegistered,
  EnsureTheFamilyIsUnchanged,
  EnsureTheFolderIsThere,
  EnsureTheRegistrationWasAccepted,
  EnsureTheRegistrationWasRefused,
  EnsureTheValueIsAtLevel,
  EnsureTheValueKeepsItsName,
  EnsureTheValueStillShowsInNames,
  EnsureToldTheAttributeIsMissing,
  EnsureToldTheProductLacksAValue,
  EnsureToldTheProductsWouldShareAName,
  EnsureToldTheValueIsNotAllowed,
  EnsureWhetherTheFamilyHasAttribute,
  RegisterTheAttribute,
  theProductToRegister,
  whoIsLoggedIn,
} from '../../screenplay/bom-registration/product-classification';
import {
  AttemptToClassifyProduct,
  ClassifyProduct,
} from '../../screenplay/bom-registration/classify-product';
import {
  AddTheAttributeToTheFamily,
  ConfirmTheChange,
  DefineProductFamily,
  EnsureToldTheNameOfTheProductChanges,
  RemoveTheAttributeFromTheFamily,
  RemoveTheValueFromTheBranch,
  RenameAttributeValue,
  SwapTheAttributesInTheTree,
  WaitUntilAProductIsNamed,
} from '../../screenplay/bom-registration/product-classification-form';
import {
  AllowTheValues,
  DefineTheFamily,
  OrderTheAttributesInTheName,
} from '../../screenplay/bom-registration/product-classification-records';
import {
  freshProductDetails,
  NewProductDetails,
} from '../../screenplay/bom-registration/product-details';
import { itemsOf } from '../../screenplay/bom-registration/product-path';
import { EnsureMiShowsTheCurrentFullCodeOfItsProduct } from '../../screenplay/bom-registration/product-tree-correction';
import {
  EnsureFolderExistsOnce,
  EnsureFolderHoldsFolders,
  EnsureNoNewProductWasRegistered,
  EnsureNoPathChanged,
  EnsureNoProductIsAtTheRootWithCode,
  EnsureNoProductHasAnMi,
  EnsureProductIsInFolder,
  EnsureTheFullNameIsUnchanged,
  EnsureTheProductOfTheScenarioIs,
  EnsureTheProductOfTheScenarioKeepsItsPathAnd,
  EnsureThereIsAProductWithFullName,
  EnsureTheTreeIsUnchanged,
  EnsureTreeProductIsUnchangedSinceNoted,
  NoteTheProductTree,
  speakOfTheNotedProduct,
} from '../../screenplay/bom-registration/product-tree';
import {
  RegisterProduct,
  RegisterProductUnlessRegistered,
} from '../../screenplay/bom-registration/register-product';
import {
  EnsureTheNewProductFormIsStillOpen,
  EnsureTheTemporaryProductIsAtTheRoot,
} from '../../screenplay/bom-registration/temporary-product';
import { EnsureProductIsRegistered } from '../../screenplay/bom-registration/record-dependencies';

/**
 * product-classification.feature — products classified by family and attributes, the tree and the
 * automatic names made from that (issue #149, design
 * `docs/superpowers/specs/2026-12-15-product-classification-design.md`).
 *
 * Doors: the plain-voiced `When`s drive `/product-classification`, the product form on `/products`
 * and, for a starred product, the «طبقه‌بندی محصول» dialog on its own page; every «تلاش …»,
 * precondition and fact goes over the API. The Background logs nobody in, so whoever acts is logged
 * in first unless a step did.
 *
 * Every «تلاش …», and every plain-voiced change of a family or value there already is, notes the tree
 * and the classification beforehand, which «… تغییر نکرده باشد» / «… ثبت نشده باشد» compare with. The
 * plain-voiced `When`s that define a family, register a product or classify a starred one take no
 * note, so those sentences can't follow them. Notes are forgotten in product-tree.steps.ts's `Before`.
 *
 * A step that names an attribute unquoted («با مقطع هادی "0.45"») is a regular expression: a Cucumber
 * expression has no parameter for a phrase of several words.
 */

/** Whether the running step states an outcome: several sentences are a precondition after a `Given`
 * and an outcome after a `Then`. */
let theStepStatesAnOutcome = false;
BeforeStep(({ pickleStep }) => {
  theStepStatesAnOutcome = String(pickleStep.type) === 'Outcome';
});

/** The values a step lists, «جنس هادی "مس"، مقطع هادی "0.52" و مارک "Legrand"», by attribute. */
const valuesIn = (clause: string): Record<string, string> =>
  Object.fromEntries(
    [...clause.matchAll(/(?:،\s*|و\s+)?([^"،]+?)\s*"([^"]*)"\s*/g)].map(
      ([, attribute, value]) => [attribute.trim(), value],
    ),
  );

// ---------------------------------------------------------------------------------------------
// Families, attributes and allowed values — preconditions (product-tree.feature and
// registring-product.feature state them too)

Given(
  '(اینکه )خانواده {string} با ترتیب ویژگی های {string} در درخت تعریف شده باشد',
  (family: string, attributes: string) =>
    asTheSystemAdmin(DefineTheFamily(family, itemsOf(attributes))),
);

Given(
  'ترتیب ویژگی ها در نام خودکار {string} {string} باشد',
  (family: string, attributes: string) =>
    asTheSystemAdmin(OrderTheAttributesInTheName(family, itemsOf(attributes))),
);

const allowedEverywhere = (attribute: string, family: string, values: string) =>
  asTheSystemAdmin(AllowTheValues(family, attribute, itemsOf(values)));

Given('مقادیر مجاز {string} در {string} {string} باشند', allowedEverywhere);

Given(
  'مقادیر مجاز {string} در همه شاخه های {string} {string} باشد/باشند',
  allowedEverywhere,
);

Given(
  'مقادیر مجاز {string} در همه شاخه های {string} {string} باشند و {string} در نام نیاید',
  (attribute: string, family: string, values: string, hidden: string) =>
    asTheSystemAdmin(
      AllowTheValues(family, attribute, itemsOf(values), [hidden]),
    ),
);

Then(
  '(اینکه )مقادیر مجاز {string} در شاخه {string} (فقط ){string} باشد/باشند',
  (attribute: string, branch: string, values: string) =>
    theStepStatesAnOutcome
      ? asAnObserver(
          EnsureTheBranchAllowsExactly(attribute, branch, itemsOf(values)),
        )
      : asTheSystemAdmin(AllowTheValues(branch, attribute, itemsOf(values))),
);

// ---------------------------------------------------------------------------------------------
// Products — preconditions

const productIsRegistered = (
  details: Pick<NewProductDetails, 'name' | 'naming' | 'classification'>,
) =>
  asTheSystemAdmin(
    RegisterProductUnlessRegistered(
      freshProductDetails({ ...details, components: [] }),
    ),
  );

// After an attempt that is allowed («<نتیجه>»), the same sentence is its outcome: accepted, and there.
Then('(اینکه )محصول {string} ثبت شده باشد', async (name: string) => {
  if (!theStepStatesAnOutcome) {
    return productIsRegistered({ name });
  }
  await actorInTheSpotlight().attemptsTo(EnsureTheRegistrationWasAccepted());
  return asAnObserver(EnsureProductIsRegistered(name));
});

Given(
  'اینکه محصولات {string} و {string} ثبت شده باشند',
  async (first: string, second: string) => {
    await productIsRegistered({ name: first });
    return productIsRegistered({ name: second });
  },
);

Given(
  'محصول {string} در خانواده {string} ثبت شده باشد',
  (name: string, family: string) =>
    productIsRegistered({ name, classification: { family, values: {} } }),
);

Given(
  /^اینکه محصول "([^"]*)" با ([^"]+) "([^"]*)" ثبت شده باشد$/,
  (name: string, attribute: string, value: string) =>
    productIsRegistered({
      name,
      classification: { values: { [attribute]: value } },
    }),
);

Given(
  /^محصولی در خانواده "([^"]*)" با ([^"]+) "([^"]*)" ثبت شده باشد$/,
  (family: string, attribute: string, value: string) =>
    productIsRegistered({
      name: '',
      classification: { family, values: { [attribute]: value } },
    }),
);

Given(
  /^اینکه محصولی با نام دستی "([^"]*)" در خانواده "([^"]*)" با ([^"]+) "([^"]*)" ثبت شده باشد$/,
  (name: string, family: string, attribute: string, value: string) =>
    productIsRegistered({
      name,
      naming: 'manual',
      classification: { family, values: { [attribute]: value } },
    }),
);

Given(
  /^محصولی با نام دستی "([^"]*)" با ([^"]+) "([^"]*)" در خانواده "([^"]*)" ثبت شده باشد$/,
  (name: string, attribute: string, value: string, family: string) =>
    productIsRegistered({
      name,
      naming: 'manual',
      classification: { family, values: { [attribute]: value } },
    }),
);

// Checked, not arranged: no step before them registers one.
Given('برای این محصولات هیچ روش تولیدی ثبت نشده باشد', () =>
  asTheSystemAdmin(EnsureNoProductHasAnMi()),
);

Given('اینکه هیچ محصولی در خانواده {string} ثبت نشده باشد', (family: string) =>
  asTheSystemAdmin(EnsureNoProductIsIn(family)),
);

Given(
  /^اینکه هیچ محصولی با ([^"]+) "([^"]*)" در شاخه "([^"]*)" ثبت نشده باشد$/,
  (attribute: string, value: string, branch: string) =>
    asTheSystemAdmin(EnsureNoProductIsIn(branch, { name: attribute, value })),
);

// ---------------------------------------------------------------------------------------------
// Registering a product — the form on /products, or the API for «تلاش …»

When(
  /^([^\s"]+) محصولی (?:با نام دستی "([^"]*)" )?در خانواده "([^"]+)" با ((?:[^"]+"[^"]*")+) ثبت می کند$/,
  async (
    actorName: string,
    manualName: string | undefined,
    family: string,
    values: string,
  ) => {
    const actor = await whoIsLoggedIn(actorName);
    return actor.attemptsTo(
      RegisterProduct.using(
        theProductToRegister({
          name: manualName ?? '',
          naming: manualName ? 'manual' : 'automatic',
          classification: { family, values: valuesIn(values) },
        }),
      ),
    );
  },
);

// 201 is an answer too: one row of «ساختار کابل مجاز بسته به نوع کابل …» is allowed. Which it was is
// its `Then`'s to say — «هیچ محصول جدیدی ثبت نشده باشد» requires a refusal, «محصول … ثبت شده باشد» a
// 201.
When(
  /^([^\s"]+) تلاش می کند محصولی (?:با نام دستی "([^"]*)" )?در خانواده "([^"]+)" (?:فقط )?با ((?:[^"]+"[^"]*")+) ثبت کند$/,
  (
    actorName: string,
    manualName: string | undefined,
    family: string,
    values: string,
  ) =>
    attempts(
      actorName,
      AttemptToRegisterProductInFamily({
        family,
        values: valuesIn(values),
        naming: manualName ? 'manual' : 'automatic',
        name: manualName,
      }),
      [201, 400, 403, 409],
    ),
);

// Also registring-temporary-product.feature's, two of whose attempts are made in the product form.
Then('هیچ محصول جدیدی ثبت نشده باشد', async () => {
  await actorInTheSpotlight().attemptsTo(
    lastRefusalDoor() === 'browser'
      ? EnsureTheNewProductFormIsStillOpen()
      : EnsureTheRegistrationWasRefused(),
  );
  return asAnObserver(EnsureNoNewProductWasRegistered());
});

Then(
  'پیغام خطای مجاز نبودن مقدار {string} در این شاخه نشان داده شود',
  (value: string) =>
    actorInTheSpotlight().attemptsTo(EnsureToldTheValueIsNotAllowed(value)),
);

Then('پیغام خطای خالی بودن ویژگی {string} نشان داده شود', (attribute: string) =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheAttributeIsMissing(attribute)),
);

// ---------------------------------------------------------------------------------------------
// Classifying a starred product — the dialog on its page, or the API for «تلاش …»

// For a product in use, without the confirming words, it stops at the confirmation, which the next
// step answers.
When(
  /^(\S+) محصول "([^"]*)" را (?:با نام دستی "([^"]*)" )?در خانواده "([^"]+)" با ((?:[^"]+"[^"]*")+) طبقه بندی می کند( و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند)?$/,
  async (
    actorName: string,
    fullName: string,
    manualName: string | undefined,
    family: string,
    values: string,
    confirming: string | undefined,
  ) => {
    const actor = await whoIsLoggedIn(actorName);
    const classify = confirming
      ? ClassifyProduct.confirmingTheCorrection
      : ClassifyProduct.using;
    return actor.attemptsTo(
      classify(
        fullName,
        { family, values: valuesIn(values) },
        // Cucumber gives a group that took no part as null or undefined.
        manualName ?? undefined,
      ),
    );
  },
);

// Which refusal it was is its `Then`'s to say.
When(
  /^(\S+) تلاش می کند محصول "([^"]*)" را در خانواده "([^"]+)" با ((?:[^"]+"[^"]*")+) طبقه بندی کند$/,
  (actorName: string, fullName: string, family: string, values: string) =>
    attempts(
      actorName,
      AttemptToClassifyProduct(fullName, { family, values: valuesIn(values) }),
      [400, 403, 409],
    ),
);

Then('محصولی با کد {string} در ریشه درخت نباشد', (code: string) =>
  asAnObserver(EnsureNoProductIsAtTheRootWithCode(code)),
);

Then(
  'محصول {string} با کد {string} همچنان در ریشه درخت باشد',
  (fullName: string, code: string) =>
    asAnObserver(EnsureTheTemporaryProductIsAtTheRoot(fullName, code)),
);

// ---------------------------------------------------------------------------------------------
// Changing the classification — in the browser

When(
  '{actor} خانواده {string} را با ویژگی های {string} تعریف می کند',
  (actor: Actor, name: string, attributes: string) =>
    actor.attemptsTo(DefineProductFamily(name, itemsOf(attributes))),
);

/** A change judged against how things stood: noted as the System Admin, then made by the actor. */
const changes = async (
  actor: Actor,
  change: Parameters<Actor['attemptsTo']>[0],
) => {
  await asTheSystemAdmin(NoteTheProductTree());
  return actor.attemptsTo(change);
};

// Products are affected, so the site asks first; the next step answers.
When(
  '{actor} نام مقدار {string} را به {string} تغییر می دهد',
  (actor: Actor, value: string, newName: string) =>
    changes(
      actor,
      RenameAttributeValue.leavingTheConfirmationOpen(value, newName),
    ),
);

When(
  '{actor} نام مقدار {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, value: string, newName: string) =>
    changes(actor, RenameAttributeValue.using(value, newName)),
);

When(
  '{actor} جای {string} و {string} را در درخت {string} عوض می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, first: string, second: string, family: string) =>
    changes(actor, SwapTheAttributesInTheTree(family, first, second)),
);

// «نوع بسته بندی» and its value are registered first: the step adds the attribute, it does not
// define it. «هر دو محصول» are the two the scenario registered, so all the family has.
When(
  '{actor} ویژگی {string} را پس از {string} به {string} اضافه می کند و مقدار آن را برای هر دو محصول {string} تعیین می کند',
  async (
    actor: Actor,
    attribute: string,
    after: string,
    family: string,
    value: string,
  ) => {
    await asTheSystemAdmin(RegisterTheAttribute(attribute, [value]));
    return changes(
      actor,
      AddTheAttributeToTheFamily({ family, attribute, after, value }),
    );
  },
);

When(
  '{actor} ویژگی {string} را از {string} برمی دارد',
  (actor: Actor, attribute: string, family: string) =>
    changes(actor, RemoveTheAttributeFromTheFamily(family, attribute)),
);

When(
  '{actor} مقدار {string} را از شاخه {string} حذف می کند',
  (actor: Actor, value: string, branch: string) =>
    changes(actor, RemoveTheValueFromTheBranch(value, branch)),
);

Then(
  'پیش از تایید به او گفته شود که نام محصول {string} تغییر می کند',
  (fullName: string) => {
    speakOfTheNotedProduct(fullName);
    return actorInTheSpotlight().attemptsTo(
      EnsureToldTheNameOfTheProductChanges(fullName),
    );
  },
);

// One sentence, an action and its outcome. «آن محصول» is the one the confirmation named.
Then(
  'اگر تایید کند، نام کامل آن محصول {string} و مسیر آن {string} باشد',
  async (fullName: string, path: string) => {
    await actorInTheSpotlight().attemptsTo(
      ConfirmTheChange(),
      WaitUntilAProductIsNamed(fullName),
    );
    return asAnObserver(EnsureTheProductOfTheScenarioIs({ fullName, path }));
  },
);

// ---------------------------------------------------------------------------------------------
// The «تلاش …» changes — over the API

When(
  '{actorName} تلاش می کند خانواده {string} را تعریف کند',
  (actorName: string, name: string) =>
    attempts(actorName, AttemptToChangeTheClassification.defineFamily(name)),
);

When(
  '{actorName} تلاش می کند ویژگی {string} را تعریف کند',
  (actorName: string, name: string) =>
    attempts(actorName, AttemptToChangeTheClassification.defineAttribute(name)),
);

// product-tree.feature's «نام … نمی تواند خالی باشد».
When(
  '{actorName} تلاش می کند خانواده ای با نام {string} را تعریف کند',
  (actorName: string, name: string) =>
    attempts(
      actorName,
      AttemptToChangeTheClassification.defineFamily(name),
      [400],
    ),
);

When(
  '{actorName} تلاش می کند ویژگی ای با نام {string} را تعریف کند',
  (actorName: string, name: string) =>
    attempts(
      actorName,
      AttemptToChangeTheClassification.defineAttribute(name),
      [400],
    ),
);

When(
  '{actorName} تلاش می کند مقداری برای ویژگی {string} با نام {string} را تعریف کند',
  (actorName: string, attribute: string, name: string) =>
    attempts(
      actorName,
      AttemptToChangeTheClassification.defineValue(attribute, name),
      [400],
    ),
);

When(
  '{actorName} تلاش می کند مقدار {string} را به مقادیر {string} در شاخه {string} اضافه کند',
  (actorName: string, value: string, attribute: string, branch: string) =>
    attempts(
      actorName,
      AttemptToChangeTheClassification.allowValue(value, attribute, branch),
    ),
);

When(
  '{actorName} تلاش می کند مقدار {string} را از شاخه {string} حذف کند',
  (actorName: string, value: string, branch: string) =>
    attempts(
      actorName,
      AttemptToChangeTheClassification.disallowValue(value, branch),
    ),
);

When(
  '{actorName} تلاش می کند تعیین کند که مقدار {string} در نام نیاید',
  (actorName: string, value: string) =>
    attempts(actorName, AttemptToChangeTheClassification.hideFromNames(value)),
);

When(
  '{actorName} تلاش می کند نام مقدار {string} را به {string} تغییر دهد',
  (actorName: string, value: string, newName: string) =>
    attempts(
      actorName,
      AttemptToChangeTheClassification.renameValue(value, newName),
    ),
);

When(
  '{actorName} تلاش می کند جای {string} و {string} را در درخت {string} عوض کند',
  (actorName: string, first: string, second: string, family: string) =>
    attempts(
      actorName,
      AttemptToChangeTheClassification.swapInTheTree(first, second, family),
    ),
);

When(
  '{actorName} تلاش می کند ویژگی {string} را با مقدار {string} برای همه محصولات به {string} اضافه کند',
  async (
    actorName: string,
    attribute: string,
    value: string,
    family: string,
  ) => {
    await asTheSystemAdmin(RegisterTheAttribute(attribute, [value]));
    return attempts(
      actorName,
      AttemptToChangeTheClassification.addAttribute(family, attribute, value),
    );
  },
);

// The step names no value, so it is the fixture's.
When(
  '{actorName} تلاش می کند ویژگی {string} را به {string} اضافه کند و مقدار آن را فقط برای محصول {string} تعیین کند',
  async (
    actorName: string,
    attribute: string,
    family: string,
    product: string,
  ) => {
    await asTheSystemAdmin(RegisterTheAttribute(attribute, ['حلقه']));
    return attempts(
      actorName,
      AttemptToChangeTheClassification.addAttribute(family, attribute, 'حلقه', [
        product,
      ]),
    );
  },
);

When(
  '{actorName} تلاش می کند ویژگی {string} را از {string} بردارد',
  (actorName: string, attribute: string, family: string) =>
    attempts(
      actorName,
      AttemptToChangeTheClassification.removeAttribute(attribute, family),
    ),
);

// The lookahead leaves «نام محصول …» and «کد محصول …» to the steps that change those.
When(
  /^([^\s"]+) تلاش می کند ((?!نام |کد )[^"]+) محصول "([^"]*)" را به "([^"]*)" تغییر دهد$/,
  (actorName: string, attribute: string, product: string, value: string) =>
    attempts(
      actorName,
      AttemptThroughARemovedDoor.changeTheAttributeOfProduct(
        product,
        attribute,
        value,
      ),
      [400],
    ),
);

When(
  '{actorName} تلاش می کند پوشه {string} را در پوشه {string} بسازد',
  (actorName: string, name: string, parentPath: string) =>
    attempts(
      actorName,
      AttemptThroughARemovedDoor.makeFolder(name, parentPath),
      [404],
    ),
);

When(
  '{actorName} تلاش می کند پوشه {string} را به پوشه {string} منتقل کند',
  async (actorName: string, path: string, destinationPath: string) => {
    await asTheSystemAdmin(EnsureTheFolderIsThere(destinationPath));
    return attempts(
      actorName,
      AttemptThroughARemovedDoor.moveFolder(path, destinationPath),
      [404],
    );
  },
);

When(
  '{actorName} تلاش می کند محصول {string} را به پوشه {string} منتقل کند',
  async (actorName: string, product: string, destinationPath: string) => {
    await asTheSystemAdmin(EnsureTheFolderIsThere(destinationPath));
    return attempts(
      actorName,
      AttemptThroughARemovedDoor.moveProduct(product, destinationPath),
      [400],
    );
  },
);

// ---------------------------------------------------------------------------------------------
// Facts about the classification

Then('خانواده {string} در سیستم ثبت شده باشد', (name: string) =>
  asAnObserver(EnsureTheFamilyIsRegistered(name)),
);

Then('ساختار طبقه بندی محصولات تغییر نکرده باشد', () =>
  asAnObserver(EnsureTheClassificationIsUnchanged()),
);

Then(
  'ساختار خانواده {string} و محصول {string} تغییر نکرده باشند',
  (family: string, product: string) =>
    asAnObserver(
      EnsureTheFamilyIsUnchanged(family),
      EnsureTreeProductIsUnchangedSinceNoted(product),
    ),
);

Then('ویژگی های {string} {string} باشند', (family: string, list: string) =>
  asAnObserver(EnsureTheFamilyHasAttributes(family, itemsOf(list))),
);

Then(
  '{string} همچنان از ویژگی های {string} باشد',
  (attribute: string, family: string) =>
    asAnObserver(EnsureWhetherTheFamilyHasAttribute(family, attribute, true)),
);

Then(
  'ویژگی {string} به {string} اضافه نشده باشد',
  (attribute: string, family: string) =>
    asAnObserver(EnsureWhetherTheFamilyHasAttribute(family, attribute, false)),
);

Then(
  '{string} همچنان از مقادیر مجاز {string} در شاخه {string} باشد',
  (value: string, attribute: string, branch: string) =>
    asAnObserver(EnsureTheBranchStillAllows(value, attribute, branch)),
);

Then('نام مقدار {string} تغییر نکرده باشد', (value: string) =>
  asAnObserver(EnsureTheValueKeepsItsName(value)),
);

Then('{string} همچنان در نام محصولات بیاید', (value: string) =>
  asAnObserver(EnsureTheValueStillShowsInNames(value)),
);

Then(
  /^(?:[^"]+) هر دو محصول مقدار "([^"]*)" از یک ویژگی واحد "([^"]*)" باشد$/,
  (value: string, attribute: string) =>
    asAnObserver(EnsureBothProductsShareTheValue(attribute, value)),
);

const LEVELS = ['اول', 'دوم', 'سوم', 'چهارم', 'پنجم'];

const levelNamed = (ordinal: string): number => {
  const at = LEVELS.indexOf(ordinal);
  if (at < 0) {
    throw new Error(`«${ordinal}» is not a level this step knows.`);
  }
  return at + 1;
};

// «محصول "کابل شبکه"» is the product of that family.
Then(
  '{string} در مسیر محصول {string} سطح {word} و در مسیر محصول {string} سطح {word} زیر خانواده باشد',
  (
    value: string,
    firstFamily: string,
    firstLevel: string,
    secondFamily: string,
    secondLevel: string,
  ) =>
    asAnObserver(
      EnsureTheValueIsAtLevel(value, firstFamily, levelNamed(firstLevel)),
      EnsureTheValueIsAtLevel(value, secondFamily, levelNamed(secondLevel)),
    ),
);

// ---------------------------------------------------------------------------------------------
// Facts about products and their folders

Then('نام کامل محصول (همچنان ){string} باشد', (fullName: string) =>
  asAnObserver(EnsureThereIsAProductWithFullName(fullName)),
);

Then('محصول در پوشه {string} ثبت شده باشد', (path: string) =>
  asAnObserver(EnsureTheProductOfTheScenarioIs({ path })),
);

Then(
  /^([^"]+) آن "([^"]*)" و مسیر آن "([^"]*)" باشد$/,
  (attribute: string, value: string, path: string) =>
    asAnObserver(
      EnsureTheProductOfTheScenarioIs({
        path,
        attribute: { name: attribute, value },
      }),
    ),
);

Then(
  /^([^"]+) آن محصول همچنان "([^"]*)" و مسیر آن تغییر نکرده باشد$/,
  (attribute: string, value: string) =>
    asAnObserver(
      EnsureTheProductOfTheScenarioKeepsItsPathAnd(attribute, value),
    ),
);

Then('مسیر محصول {string} {string} باشد', (product: string, path: string) =>
  asAnObserver(EnsureProductIsInFolder(product, path)),
);

Then('نام کامل محصول تغییر نکرده باشد', () =>
  asAnObserver(EnsureTheFullNameIsUnchanged()),
);

Then('نام کامل محصول {string} تغییر نکرده باشد', (product: string) =>
  asAnObserver(EnsureTheFullNameIsUnchanged(product)),
);

Then('مسیر هیچ یک از دو محصول تغییر نکرده باشد', () =>
  asAnObserver(EnsureNoPathChanged()),
);

Then('درخت محصولات تغییر نکرده باشد', () =>
  asAnObserver(EnsureTheTreeIsUnchanged()),
);

/** The folder the last «پوشه … فقط یک بار …» named: «و شامل پوشه های …» is about it. */
let thatFolder = '';

Then('پوشه {string} فقط یک بار در درخت وجود داشته باشد', (path: string) => {
  thatFolder = path;
  return asAnObserver(EnsureFolderExistsOnce(path));
});

Then(
  'شامل پوشه های {string} و {string} باشد',
  (first: string, second: string) =>
    asAnObserver(EnsureFolderHoldsFolders(thatFolder, [first, second])),
);

Then('روش تولید {string} کد کامل جدید آن محصول را نشان دهد', (miCode: string) =>
  asAnObserver(EnsureMiShowsTheCurrentFullCodeOfItsProduct(miCode)),
);

// ---------------------------------------------------------------------------------------------
// What the actor was told

Then(
  'به او گفته شود که محصولات {string} و {string} هم نام می شوند',
  (first: string, second: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheProductsWouldShareAName([first, second]),
    ),
);

Then(
  'به او گفته شود که مقدار {string} برای محصول {string} تعیین نشده است',
  (attribute: string, product: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheProductLacksAValue(attribute, product),
    ),
);

Then(
  'به او گفته شود که {string} {int} محصول دارد',
  (_family: string, count: number) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheRecordIsUsedIn({ kind: 'product', count }),
    ),
);

Then(
  'به او گفته شود که {string} در {int} محصول {string} استفاده شده است',
  (_value: string, count: number, product: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheRecordIsUsedIn({ kind: 'product', count, name: product }),
    ),
);
