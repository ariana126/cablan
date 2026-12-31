import { Given, When, Then } from '@cucumber/cucumber';
import {
  Activity,
  Actor,
  actorCalled,
  actorInTheSpotlight,
} from '@serenity-js/core';
import {
  AcceptTheStandardBomOfferOfTheMi,
  CorrectTheMiStandardLength,
  DeclineTheStandardBomOfferOfTheMi,
  DeleteMi,
  EditMi,
  EnsureComponentAndMaterialAreRegistered,
  EnsureMiBelongsToProduct,
  EnsureMiComponentHolds,
  EnsureMiComponentIsMadeOf,
  EnsureMiComponentOrder,
  EnsureMiHasTheCompositionOf,
  EnsureMiIsAsNoted,
  EnsureMiIsAsRegistered,
  EnsureMiIsRegisteredWith,
  EnsureMiStandardLength,
  EnsureNoMiHasCode,
  EnsureNoNewMiWasRegistered,
  EnsureNoStandardBomIsOfferedForTheMi,
  EnsureProductHasMis,
  EnsureTheMiFieldErrorIsShown,
  EnsureTheMiFormComposition,
  EnsureTheMiFormShowsAnError,
  EnsureTheNewMiFormIsFilledWith,
  EnsureToldTheMiNamesAnUnregistered,
  AttemptToRegisterMiWithUnregistered,
  AttemptToRepeatAnEntryOfTheMi,
  EnsureToldTheMiRepeatsAn,
  asProductComponents,
  MiField,
  MiSpec,
  mayWriteMis,
  namesFrom,
  noteEveryMi,
  PatchTheMi,
  RegisterMi,
  RegisterSimilarMi,
  ReorderAndAddMiComponent,
  ReorderMiComponents,
  theMiLastSetOutToRegister,
  theMisWereNoted,
} from '../../screenplay/bom-registration/manufacturing-instruction';
import {
  OpenNewMiForm,
  OpenSimilarMiForm,
} from '../../screenplay/bom-registration/mi-form';
import {
  AttemptTheMiCompositionChange,
  AttemptToAddMaterialWithSomeStandardWeights,
  AttemptToReplaceAMaterialTwiceInOneCorrection,
  CorrectMiComposition,
  DraftTheMiCompositionChange,
  EnsureTheStandardWeightErrorIsShownFor,
  EnsureToldALineWasReplacedTwice,
} from '../../screenplay/bom-registration/mi-composition-correction';
import {
  EnsureDailyBomBelongsToProduct,
  EnsureDailyBomComponentIsMadeOf,
  EnsureDailyBomIsUnchanged,
  EnsureDailyBomLineIsUnmeasured,
  EnsureDailyBomWeightIs,
  EnsureNoEditWasLoggedFor,
  EnsureOnlyOneMiCorrectionWasLogged,
  EnsureStandardBomBelongsToProduct,
  EnsureStandardBomComponentLacksMaterial,
  EnsureStandardBomLacksComponent,
  EnsureStandardBomOfMiHasMiCode,
  EnsureStandardWeightIs,
  EnsureThatMiCorrectionEntryRecords,
  EnsureTheMiCompositionCorrectionWasLogged,
  EnsureTheMiCorrectionWasLogged,
  NoteEveryDailyBom,
  RegisterDailyBomWeighing,
} from '../../screenplay/bom-registration/mi-correction-effects';
import {
  ChangeInTheMiForm,
  CorrectTheMi,
  EnsureTheDailyBomIsSeenUnderProduct,
  EnsureToldWhatTheCorrectionAffects,
  RemoveFromTheMiComposition,
} from '../../screenplay/bom-registration/mi-full-correction';
import { EnsureDailyBomHasMiCode } from '../../screenplay/bom-registration/daily-bom-pinning';
import { theStandardBomRegisteredWithMiCode } from '../../screenplay/bom-registration/standard-bom-details';
import {
  NewBomDetails,
  freshBomDetailsFor,
  rememberAttempt,
} from '../../screenplay/bom-registration/bom-details';
import { RegisterBom } from '../../screenplay/bom-registration/register-bom';
import { defineOrderAsTheSystemAdminUnlessDefined } from '../../screenplay/planning/define-order';
import { EnsureOrderHoldsExactly } from '../../screenplay/planning/order-facts';
import {
  LogInAsPersona,
  LogInAsPersonaUnlessLoggedIn,
} from '../../screenplay/common/personas';
import { keepingTheSpotlight } from '../../screenplay/common/spotlight';
import {
  EnsureComponentOrderOfDailyBom,
  EnsureComponentOrderOfStandardBom,
} from '../../screenplay/bom-registration/component-order';
import {
  CancelTheStandardBomForm,
  EnsureTheMiOfTheStandardBomFormIsLocked,
  EnsureTheStandardBomFormIsOpenForMi,
  RegisterStandardBomInTheOpenForm,
} from '../../screenplay/bom-registration/standard-bom-offer';
import {
  EnsureTheNotedDailyBomsAreStillRegistered,
  EnsureTheRegistrationsAndMeasuredWeightsOfTheNotedDailyBomsAreUnchanged,
  NoteTheAuditLogBeforeTheCorrection,
} from '../../screenplay/bom-registration/standard-bom-correction-effects';
import {
  EnsureProductIsRegistered,
  NoteTheStandardBom,
} from '../../screenplay/bom-registration/record-dependencies';
import { RegisterUnderlyingComponentsAndMaterials } from '../../screenplay/bom-registration/products-form';
import {
  freshMaterialInComponent,
  freshProductDetails,
} from '../../screenplay/bom-registration/product-details';
import { RegisterProductUnlessRegistered } from '../../screenplay/bom-registration/register-product';
import {
  EnsureMenuEntryIsRightAbove,
  OpenTheMainMenuCategory,
} from '../../screenplay/home/main-menu-access';
import {
  performAsAnObserverOtherThanTheActor,
  performAsTheSystemAdmin,
} from '../../screenplay/common/observer';
import { triedThrough } from '../../screenplay/common/refusal-door-context';
import { EnsureToldTheRecordIsUsedIn } from '../../screenplay/common/record-dependents';
import { theMiCodeErrorIsAbout } from '../../screenplay/common/mi-code-error-context';

// Manufacturing information («روش تولید», MI) — registring-mi.feature (plan
// `2026-12-07-manufacturing-information.md`, Q1).
//
// Doors: every plain active `When` drives `/manufacturing-instructions` (`mi-form.ts`); a «تلاش …»
// goes through the browser for a role that may write MIs (مدیر بازرسی, مدیر کارخانه, مدیر سیستم — the
// refusal is the form's or the dialog's alert, `common/refusal-door-context.ts`) and over HTTP for
// one that may not (the backend's 403). Every attempt notes the MIs first, so «… ویرایش نشده باشد»,
// «… جدیدی ثبت نشده باشد» and «ترکیب … تغییر نکرده باشد» compare with how they stood. Facts are read
// over HTTP by an observer, so the actor's last response survives for «پیغام خطای …».
//
// The MI and standard-BOM preconditions shared with other features («روش تولید … برای محصول … با جز
// … ثبت شده باشد», «آنالیز استاندارد … ثبت شده باشد», «برای روش تولید … هیچ آنالیز استانداردی ثبت
// نشده باشد», «وزن استاندارد مواد اولیه … آنالیز استاندارد … برابر … باشد», …) live in
// step-definitions/common.steps.ts; «از او پرسیده شود …» in ./registring-product.steps.ts.

const asAnObserver = performAsAnObserverOtherThanTheActor;

/** A «تلاش …»: the browser for a role that may write MIs, HTTP otherwise — the MIs noted first. */
const attempts = async (
  actor: Actor,
  throughTheBrowser: Activity,
  overHttp: Activity,
): Promise<void> => {
  await noteEveryMi();
  if (mayWriteMis(actor.name)) {
    triedThrough('browser');
    return actor.attemptsTo(throughTheBrowser);
  }
  triedThrough('api');
  return actor.attemptsTo(overHttp);
};

/** A change only the browser offers, tried by a role that may write MIs. */
const attemptsInTheBrowser = async (
  actor: Actor,
  change: Activity,
): Promise<void> => {
  await noteEveryMi();
  triedThrough('browser');
  return actor.attemptsTo(change);
};

const oneComponent = (componentName: string, ...materials: string[]) => ({
  name: componentName,
  materials,
});

/** A component a step adds without naming its material: a fresh one. */
const aComponentNamed = (componentName: string) =>
  oneComponent(componentName, freshMaterialInComponent().name);

// ---------------------------------------------------------------------------------------------
// پیش زمینه

Then(
  'جزهای {string} و {string} و مواد اولیه {string}، {string} و {string} در سیستم ثبت شده باشند',
  (
    firstComponent: string,
    secondComponent: string,
    firstMaterial: string,
    secondMaterial: string,
    thirdMaterial: string,
  ) =>
    performAsTheSystemAdmin(
      RegisterUnderlyingComponentsAndMaterials(
        asProductComponents([
          oneComponent(
            firstComponent,
            firstMaterial,
            secondMaterial,
            thirdMaterial,
          ),
          oneComponent(secondComponent),
        ]),
      ),
    ),
);

// ---------------------------------------------------------------------------------------------
// Registering, editing and deleting — the browser

When(
  '{actor} روش تولید {string} را با متراژ استاندارد {string} و جز {string} از مواد اولیه {string} برای محصول {string} ثبت می کند',
  (
    actor: Actor,
    miCode: string,
    standardLength: string,
    componentName: string,
    materialName: string,
    productName: string,
  ) =>
    // The product is this step's precondition where no background registered it (registring-
    // product's factory-manager example names «کابل NYY» and nothing else): made true as the
    // System Admin, a no-op where it is already registered.
    performAsTheSystemAdmin(
      RegisterProductUnlessRegistered(
        freshProductDetails({ name: productName, components: [] }),
      ),
    ).then(() =>
      actor.attemptsTo(
        RegisterMi.leavingTheOfferOpen({
          miCode,
          productName,
          standardLength: Number(standardLength),
          recipe: [oneComponent(componentName, materialName)],
        }),
      ),
    ),
);

When(
  '{actor} روش تولید {string} را با متراژ استاندارد {string} و جز {string} از مواد اولیه {string} و {string} برای محصول {string} ثبت می کند',
  (
    actor: Actor,
    miCode: string,
    standardLength: string,
    componentName: string,
    firstMaterial: string,
    secondMaterial: string,
    productName: string,
  ) =>
    actor.attemptsTo(
      RegisterMi.using({
        miCode,
        productName,
        standardLength: Number(standardLength),
        recipe: [oneComponent(componentName, firstMaterial, secondMaterial)],
      }),
    ),
);

When(
  '{actor} روش تولید {string} را با جز {string} از مواد اولیه {string} و {string} و جز {string} از مواد اولیه {string} برای محصول {string} ثبت می کند',
  (
    actor: Actor,
    miCode: string,
    firstComponent: string,
    firstMaterial: string,
    secondMaterial: string,
    secondComponent: string,
    thirdMaterial: string,
    productName: string,
  ) =>
    actor.attemptsTo(
      RegisterMi.using({
        miCode,
        productName,
        recipe: [
          oneComponent(firstComponent, firstMaterial, secondMaterial),
          oneComponent(secondComponent, thirdMaterial),
        ],
      }),
    ),
);

When(
  '{actor} روش تولید {string} را با اجزای {string}، {string} و {string} به همین ترتیب برای محصول {string} ثبت می کند',
  (
    actor: Actor,
    miCode: string,
    first: string,
    second: string,
    third: string,
    productName: string,
  ) =>
    actor.attemptsTo(
      RegisterMi.using({
        miCode,
        productName,
        recipe: [first, second, third].map(aComponentNamed),
      }),
    ),
);

When(
  '{actor} متراژ استاندارد روش تولید {string} را به {string} تغییر می دهد',
  (actor: Actor, miCode: string, standardLength: string) =>
    actor.attemptsTo(EditMi.standardLength(miCode, standardLength)),
);

When(
  '{actor} روش تولید {string} را حذف می کند',
  (actor: Actor, miCode: string) => actor.attemptsTo(DeleteMi.using(miCode)),
);

When(
  '{actor} ترتیب اجزای روش تولید {string} را به {string} تغییر می دهد',
  (actor: Actor, miCode: string, order: string) =>
    actor.attemptsTo(ReorderMiComponents.using(miCode, namesFrom(order))),
);

// ---------------------------------------------------------------------------------------------
// Facts

Then(
  'روش تولید {string} با متراژ استاندارد {string} برای محصول {string} در سیستم ثبت شده باشد',
  (miCode: string, standardLength: string, productName: string) =>
    asAnObserver(
      EnsureMiIsRegisteredWith(miCode, {
        standardLength: Number(standardLength),
        productName,
      }),
    ),
);

Then('روش تولید {string} در سیستم ثبت شده باشد', (miCode: string) =>
  asAnObserver(EnsureMiIsRegisteredWith(miCode, {})),
);

Then('روش تولید {string} در سیستم ثبت نشده باشد', (miCode: string) =>
  asAnObserver(EnsureNoMiHasCode(miCode)),
);

Then('روش تولید جدیدی ثبت نشده باشد', () =>
  asAnObserver(EnsureNoNewMiWasRegistered()),
);

Then(
  'روش تولید {string} متراژ استاندارد {string} داشته باشد',
  (miCode: string, standardLength: string) =>
    asAnObserver(EnsureMiStandardLength(miCode, Number(standardLength))),
);

Then('روش تولید {string} از سیستم حذف شده باشد', (miCode: string) =>
  asAnObserver(EnsureNoMiHasCode(miCode)),
);

Then('روش تولید {string} از سیستم حذف نشده باشد', (miCode: string) =>
  asAnObserver(EnsureMiIsRegisteredWith(miCode, {})),
);

// «ویرایش نشده باشد» and «ترکیب … تغییر نکرده باشد» follow an attempt, which noted the MIs.
Then('روش تولید {string} ویرایش نشده باشد', (miCode: string) =>
  asAnObserver(EnsureMiIsAsNoted(miCode)),
);

Then('ترکیب روش تولید {string} تغییر نکرده باشد', (miCode: string) =>
  asAnObserver(EnsureMiIsAsNoted(miCode)),
);

// After a similar MI's action or its cancel (the source noted first), against that note; after the
// offer's standard BOM form is cancelled, against the registration the scenario made.
Then('روش تولید {string} بدون تغییر در سیستم ثبت شده باشد', (miCode: string) =>
  asAnObserver(
    theMisWereNoted()
      ? EnsureMiIsAsNoted(miCode)
      : EnsureMiIsAsRegistered(theMiLastSetOutToRegister()),
  ),
);

Then(
  'جز {string} روش تولید {string} از مواد اولیه {string} باشد',
  (componentName: string, miCode: string, materialName: string) =>
    asAnObserver(
      EnsureMiComponentIsMadeOf(miCode, componentName, [materialName]),
    ),
);

Then(
  'جز {string} روش تولید {string} از مواد اولیه {string} و {string} باشد',
  (componentName: string, miCode: string, first: string, second: string) =>
    asAnObserver(
      EnsureMiComponentIsMadeOf(miCode, componentName, [first, second]),
    ),
);

Then(
  'جز {string} روش تولید {string} همچنان فقط از مواد اولیه {string} باشد',
  (componentName: string, miCode: string, materialName: string) =>
    asAnObserver(
      EnsureMiComponentIsMadeOf(miCode, componentName, [materialName]),
    ),
);

Then(
  'محصول {string} روش های تولید {string} و {string} را داشته باشد',
  (productName: string, first: string, second: string) =>
    asAnObserver(EnsureProductHasMis(productName, [first, second])),
);

Then(
  'ترتیب اجزای روش تولید {string} {string} باشد',
  (miCode: string, order: string) =>
    asAnObserver(EnsureMiComponentOrder(miCode, namesFrom(order))),
);

Then(
  'ترتیب اجزای آنالیز استاندارد {string} {string} باشد',
  (miCode: string, order: string) =>
    asAnObserver(EnsureComponentOrderOfStandardBom(miCode, namesFrom(order))),
);

Then(
  'ترتیب اجزای آنالیز روزانه {string} {string} باشد',
  (orderNumber: string, order: string) =>
    asAnObserver(EnsureComponentOrderOfDailyBom(orderNumber, namesFrom(order))),
);

Then(
  'مواد اولیه {string} در جز {string} و مواد اولیه {string} در جز {string} روش تولید {string} باشند',
  (
    firstMaterial: string,
    firstComponent: string,
    secondMaterial: string,
    secondComponent: string,
    miCode: string,
  ) =>
    asAnObserver(
      EnsureMiComponentHolds(miCode, firstComponent, firstMaterial),
      EnsureMiComponentHolds(miCode, secondComponent, secondMaterial),
    ),
);

Then(
  'محصول {string}، جز {string} و مواد اولیه {string} همچنان در سیستم ثبت شده باشند',
  (productName: string, componentName: string, materialName: string) =>
    asAnObserver(
      EnsureProductIsRegistered(productName),
      EnsureComponentAndMaterialAreRegistered(componentName, materialName),
    ),
);

Then(
  'روش تولید {string} برای محصول {string} باشد',
  (miCode: string, productName: string) =>
    asAnObserver(EnsureMiBelongsToProduct(miCode, productName)),
);

// ---------------------------------------------------------------------------------------------
// قانون: روش تولید در منوی مهندسی محصول، بالای آنالیز های استاندارد قرار دارد

When('{actor} منوی مهندسی محصول را باز می کند', (actor: Actor) =>
  actor.attemptsTo(OpenTheMainMenuCategory('مهندسی محصول')),
);

Then(
  '{string} در آن منو درست بالای {string} باشد',
  (upper: string, lower: string) =>
    actorInTheSpotlight().attemptsTo(EnsureMenuEntryIsRightAbove(upper, lower)),
);

// ---------------------------------------------------------------------------------------------
// قانون: فقط مدیر بازرسی، مدیر کارخانه و مدیر سیستم مجاز به ثبت، ویرایش یا حذف روش تولید هستند

When(
  '{actor} تلاش می کند روش تولید {string} را برای محصول {string} ثبت کند',
  (actor: Actor, miCode: string, productName: string) =>
    attempts(
      actor,
      RegisterMi.using({ miCode, productName }),
      RegisterMi.viaApiUsing({ miCode, productName }),
    ),
);

/** A length no scenario states, so the attempt is sure to be a change. */
const AN_UNSTATED_STANDARD_LENGTH = 777;

When(
  '{actor} تلاش می کند متراژ استاندارد روش تولید {string} را تغییر دهد',
  (actor: Actor, miCode: string) =>
    attempts(
      actor,
      EditMi.standardLength(miCode, String(AN_UNSTATED_STANDARD_LENGTH)),
      PatchTheMi(miCode, () => ({
        standardLength: AN_UNSTATED_STANDARD_LENGTH,
      })),
    ),
);

When(
  '{actor} تلاش می کند روش تولید {string} را حذف کند',
  (actor: Actor, miCode: string) =>
    attempts(actor, DeleteMi.using(miCode), DeleteMi.viaApiUsing(miCode)),
);

When(
  '{actor} تلاش می کند ترتیب اجزای روش تولید {string} را به {string} تغییر دهد',
  (actor: Actor, miCode: string, order: string) =>
    attempts(
      actor,
      ReorderMiComponents.using(miCode, namesFrom(order)),
      ReorderMiComponents.viaApiUsing(miCode, namesFrom(order)),
    ),
);

// ---------------------------------------------------------------------------------------------
// قانون: کد MI یکتا است … — and the other refusals the form gives

// «پیغام خطای کد MI تکراری نشان داده شود» is ./registring-standard-bom.steps.ts's; «پیغام خطای کد
// MI نشان داده شود» ./common.steps.ts's, dispatched on `common/mi-code-error-context.ts`.

When(
  '{actor} تلاش می کند روش تولید دیگری با کد MI {string} ثبت کند',
  (actor: Actor, miCode: string) => {
    theMiCodeErrorIsAbout('mi-form');
    return attemptsInTheBrowser(
      actor,
      RegisterMi.attempting({
        miCode,
        productName: 'کابل NYY',
        recipe: [oneComponent('مغزی', 'مسی')],
      }),
    );
  },
);

When(
  '{actor} تلاش می کند کد MI روش تولید {string} را به {string} تغییر دهد',
  (actor: Actor, miCode: string, newMiCode: string) => {
    theMiCodeErrorIsAbout('mi-form');
    return attempts(
      actor,
      EditMi.miCode(miCode, newMiCode),
      PatchTheMi(miCode, () => ({ miCode: newMiCode })),
    );
  },
);

When(
  '{actor} تلاش می کند محصول روش تولید {string} را به {string} تغییر دهد',
  (actor: Actor, miCode: string, productName: string) =>
    attemptsInTheBrowser(actor, EditMi.product(miCode, productName)),
);

// قانون: کد MI، متراژ استاندارد و محصول روش تولید نمی توانند خالی باشند — the form is filled by the
// «اما … را خالی می گذارد» that follows, leaving that field empty, and submitted there.

let theMiBeingEntered: MiSpec | undefined;

When('{actor} اطلاعات روش تولید جدید را وارد می کند', (_actor: Actor) => {
  theMiCodeErrorIsAbout('mi-form');
  theMiBeingEntered = {
    miCode: 'MI-900',
    productName: 'کابل NYY',
    standardLength: 500,
    recipe: [oneComponent('مغزی', 'مسی')],
  };
  return noteEveryMi();
});

const leavesEmpty = (field: MiField) => {
  if (!theMiBeingEntered) {
    throw new Error(
      'No MI was being entered — expected «… اطلاعات روش تولید جدید را وارد می کند» first.',
    );
  }
  return actorInTheSpotlight().attemptsTo(
    RegisterMi.attempting(theMiBeingEntered, field),
  );
};

When('کد MI را خالی می گذارد', () => leavesEmpty('کد MI'));
When('متراژ استاندارد را خالی می گذارد', () => leavesEmpty('متراژ استاندارد'));
When('محصول را خالی می گذارد', () => leavesEmpty('محصول'));

// «پیغام خطای متراژ استاندارد نشان داده شود» and «پیغام خطای کد MI …» are said of the MI form only
// now; their definitions dispatch to it (./registring-standard-bom.steps.ts, ./common.steps.ts).
Then('پیغام خطای محصول نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheMiFieldErrorIsShown('محصول')),
);

// قانون: هر روش تولید حداقل یک جز دارد و هر جز حداقل یک مواد اولیه

When(
  '{actor} تلاش می کند روش تولید {string} را بدون هیچ جزئی برای محصول {string} ثبت کند',
  (actor: Actor, miCode: string, productName: string) =>
    attemptsInTheBrowser(
      actor,
      RegisterMi.attempting({ miCode, productName, recipe: [] }),
    ),
);

When(
  '{actor} تلاش می کند روش تولید {string} را با جز {string} بدون هیچ مواد اولیه ای برای محصول {string} ثبت کند',
  (actor: Actor, miCode: string, componentName: string, productName: string) =>
    attemptsInTheBrowser(
      actor,
      RegisterMi.attempting({
        miCode,
        productName,
        recipe: [oneComponent(componentName)],
      }),
    ),
);

When(
  '{actor} تلاش می کند تمام اجزای روش تولید {string} را حذف کند',
  (actor: Actor, miCode: string) =>
    attemptsInTheBrowser(actor, EditMi.removingEveryComponent(miCode)),
);

Then('پیغام خطای حداقل یک جز برای روش تولید نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheMiFormShowsAnError(
      '#actor ensures the MI form says it needs at least one component',
    ),
  ),
);

Then('پیغام خطای حداقل یک مواد اولیه برای جز نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheMiFormShowsAnError(
      '#actor ensures the MI form says a component needs at least one material',
    ),
  ),
);

// قانون: در یک روش تولید هر جز فقط یک بار می آید و در هر جز هر مواد اولیه فقط یک بار (issue #146)
// — the pickers offer every registered entry on every row, so a person can pick one twice; the
// backend's 400 comes back as the dialog's alert, naming the entry.

When(
  '{actor} تلاش می کند روش تولید {string} را با دو بار جز {string} از مواد اولیه {string} برای محصول {string} ثبت کند',
  (
    actor: Actor,
    miCode: string,
    componentName: string,
    materialName: string,
    productName: string,
  ) =>
    attemptsInTheBrowser(
      actor,
      AttemptToRepeatAnEntryOfTheMi.registering(
        {
          miCode,
          productName,
          recipe: [
            oneComponent(componentName, materialName),
            oneComponent(componentName, materialName),
          ],
        },
        { componentName },
      ),
    ),
);

When(
  '{actor} تلاش می کند روش تولید {string} را با جز {string} از مواد اولیه {string} و {string} برای محصول {string} ثبت کند',
  (
    actor: Actor,
    miCode: string,
    componentName: string,
    firstMaterial: string,
    secondMaterial: string,
    productName: string,
  ) =>
    attemptsInTheBrowser(
      actor,
      AttemptToRepeatAnEntryOfTheMi.registering(
        {
          miCode,
          productName,
          recipe: [oneComponent(componentName, firstMaterial, secondMaterial)],
        },
        { componentName, materialName: secondMaterial },
      ),
    ),
);

When(
  '{actor} تلاش می کند جز {string} را دوباره به روش تولید {string} اضافه کند',
  (actor: Actor, componentName: string, miCode: string) =>
    attemptsInTheBrowser(
      actor,
      AttemptToRepeatAnEntryOfTheMi.addingTheComponentAgain(
        miCode,
        aComponentNamed(componentName),
      ),
    ),
);

When(
  '{actor} روش تولید {string} را با جز {string} از مواد اولیه {string} و جز {string} از مواد اولیه {string} برای محصول {string} ثبت می کند',
  (
    actor: Actor,
    miCode: string,
    firstComponent: string,
    firstMaterial: string,
    secondComponent: string,
    secondMaterial: string,
    productName: string,
  ) =>
    actor.attemptsTo(
      RegisterMi.using({
        miCode,
        productName,
        recipe: [
          oneComponent(firstComponent, firstMaterial),
          oneComponent(secondComponent, secondMaterial),
        ],
      }),
    ),
);

Then('پیغام خطای جز تکراری در روش تولید نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheMiRepeatsAn('component')),
);

Then('پیغام خطای مواد اولیه تکراری در جز نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheMiRepeatsAn('material')),
);

// قانون: اجزا و مواد اولیه روش تولید باید از قبل در سیستم ثبت شده باشند — the form's pickers can't
// offer what is not registered, so the attempt is the request a client would send.

When(
  '{actor} تلاش می کند روش تولید {string} را با جز ثبت نشده {string} برای محصول {string} ثبت کند',
  async (
    actor: Actor,
    miCode: string,
    componentName: string,
    productName: string,
  ) => {
    await noteEveryMi();
    triedThrough('api');
    return actor.attemptsTo(
      AttemptToRegisterMiWithUnregistered(
        { miCode, productName, recipe: [oneComponent(componentName, 'مسی')] },
        'component',
      ),
    );
  },
);

When(
  '{actor} تلاش می کند روش تولید {string} را با جز {string} از مواد اولیه ثبت نشده {string} برای محصول {string} ثبت کند',
  async (
    actor: Actor,
    miCode: string,
    componentName: string,
    materialName: string,
    productName: string,
  ) => {
    await noteEveryMi();
    triedThrough('api');
    return actor.attemptsTo(
      AttemptToRegisterMiWithUnregistered(
        {
          miCode,
          productName,
          recipe: [oneComponent(componentName, materialName)],
        },
        'material',
      ),
    );
  },
);

Then('پیغام خطای ثبت‌نشده بودن جز نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureToldTheMiNamesAnUnregistered('component'),
  ),
);

Then('پیغام خطای ثبت‌نشده بودن مواد اولیه نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureToldTheMiNamesAnUnregistered('material'),
  ),
);

// ---------------------------------------------------------------------------------------------
// قانون: ترتیب اجزای روش تولیدی که استفاده شده قابل تغییر است … اما بقیه ترکیب آن قفل است (and
// issue #94's rule for the MI) — refused changes by a role that may write MIs, in the browser

When(
  '{actor} تلاش می کند در یک ویرایش ترتیب اجزای روش تولید {string} را به {string} تغییر دهد و جز {string} را به آن اضافه کند',
  (actor: Actor, miCode: string, order: string, componentName: string) =>
    attemptsInTheBrowser(
      actor,
      ReorderAndAddMiComponent(
        miCode,
        namesFrom(order),
        aComponentNamed(componentName),
      ),
    ),
);

When(
  '{actor} تلاش می کند جز {string} را به روش تولید {string} اضافه کند',
  (actor: Actor, componentName: string, miCode: string) =>
    attemptsInTheBrowser(
      actor,
      EditMi.addingComponent(miCode, aComponentNamed(componentName)),
    ),
);

When(
  '{actor} تلاش می کند مواد اولیه {string} را در جز {string} روش تولید {string} با {string} جایگزین کند',
  (
    actor: Actor,
    materialName: string,
    componentName: string,
    miCode: string,
    replacementName: string,
  ) =>
    attemptsInTheBrowser(
      actor,
      AttemptTheMiCompositionChange(
        DraftTheMiCompositionChange.replacingMaterial(
          miCode,
          componentName,
          materialName,
          replacementName,
        ),
      ),
    ),
);

When(
  '{actor} تلاش می کند مواد اولیه {string} را از جز {string} روش تولید {string} حذف کند',
  (actor: Actor, materialName: string, componentName: string, miCode: string) =>
    attemptsInTheBrowser(
      actor,
      AttemptTheMiCompositionChange(
        DraftTheMiCompositionChange.removingMaterial(
          miCode,
          componentName,
          materialName,
        ),
      ),
    ),
);

When(
  '{actor} تلاش می کند جز {string} را از روش تولید {string} حذف کند',
  (actor: Actor, componentName: string, miCode: string) =>
    attemptsInTheBrowser(
      actor,
      AttemptTheMiCompositionChange(
        DraftTheMiCompositionChange.removingComponent(miCode, componentName),
      ),
    ),
);

// ---------------------------------------------------------------------------------------------
// قانون: مدیر سیستم متراژ استاندارد روش تولیدی را که استفاده شده اصلاح می کند … (issue #110's
// confirmation). «آنالیز روزانه … متراژ استاندارد … داشته باشد» is registring-standard-bom's.

When(
  '{actor} متراژ استاندارد روش تولید {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, miCode: string, standardLength: string) =>
    actor.attemptsTo(
      CorrectTheMiStandardLength.confirming(miCode, standardLength),
    ),
);

When(
  '{actor} متراژ استاندارد روش تولید {string} را به {string} تغییر می دهد اما اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند',
  (actor: Actor, miCode: string, standardLength: string) =>
    actor.attemptsTo(
      CorrectTheMiStandardLength.withoutConfirming(miCode, standardLength),
    ),
);

// ---------------------------------------------------------------------------------------------
// قانون: مدیر سیستم به ترکیب روش تولیدی که آنالیز استاندارد دارد جز یا مواد اولیه اضافه می کند …
// and the replacements — the MI's edit form, the stacked standard weights dialog, then issue #110's
// confirmation. The audit log is noted first («رویدادهای قبلی تغییر نکرده باشند»).

const correctsTheComposition = async (actor: Actor, correction: Activity) => {
  await performAsTheSystemAdmin(NoteTheAuditLogBeforeTheCorrection());
  return actor.attemptsTo(correction);
};

When(
  '{actor} مواد اولیه {string} را با وزن استاندارد {string} برای آنالیز استاندارد {string} به جز {string} روش تولید {string} اضافه می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (
    actor: Actor,
    materialName: string,
    weight: string,
    _standardBomMiCode: string,
    componentName: string,
    miCode: string,
  ) =>
    correctsTheComposition(
      actor,
      CorrectMiComposition.confirming(
        miCode,
        DraftTheMiCompositionChange.addingMaterialToComponent(
          miCode,
          componentName,
          materialName,
        ),
        [
          {
            componentName,
            materialName,
            weight: Number(weight),
            standardBom: 'current',
          },
        ],
      ),
    ),
);

// Declined: the MI, its standard BOM and every daily BOM noted first, for «… ویرایش نشده باشد».
When(
  '{actor} مواد اولیه {string} را با وزن استاندارد {string} برای آنالیز استاندارد {string} به جز {string} روش تولید {string} اضافه می کند اما اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند',
  async (
    actor: Actor,
    materialName: string,
    weight: string,
    standardBomMiCode: string,
    componentName: string,
    miCode: string,
  ) => {
    await noteEveryMi();
    await performAsTheSystemAdmin(
      NoteTheStandardBom(standardBomMiCode),
      NoteEveryDailyBom(),
    );
    return actor.attemptsTo(
      CorrectMiComposition.withoutConfirming(
        miCode,
        DraftTheMiCompositionChange.addingMaterialToComponent(
          miCode,
          componentName,
          materialName,
        ),
        [
          {
            componentName,
            materialName,
            weight: Number(weight),
            standardBom: 'current',
          },
        ],
      ),
    );
  },
);

When(
  '{actor} جز {string} از مواد اولیه {string} را با وزن استاندارد {string} برای آنالیز استاندارد {string} به روش تولید {string} اضافه می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (
    actor: Actor,
    componentName: string,
    materialName: string,
    weight: string,
    _standardBomMiCode: string,
    miCode: string,
  ) =>
    correctsTheComposition(
      actor,
      CorrectMiComposition.confirming(
        miCode,
        DraftTheMiCompositionChange.addingComponent(
          miCode,
          oneComponent(componentName, materialName),
        ),
        [
          {
            componentName,
            materialName,
            weight: Number(weight),
            standardBom: 'current',
          },
        ],
      ),
    ),
);

When(
  '{actor} مواد اولیه {string} را با وزن استاندارد {string} برای آنالیز استاندارد قبلی و {string} برای آنالیز استاندارد جاری به جز {string} روش تولید {string} اضافه می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (
    actor: Actor,
    materialName: string,
    previousWeight: string,
    currentWeight: string,
    componentName: string,
    miCode: string,
  ) =>
    correctsTheComposition(
      actor,
      CorrectMiComposition.confirming(
        miCode,
        DraftTheMiCompositionChange.addingMaterialToComponent(
          miCode,
          componentName,
          materialName,
        ),
        [
          {
            componentName,
            materialName,
            weight: Number(previousWeight),
            standardBom: 'previous',
          },
          {
            componentName,
            materialName,
            weight: Number(currentWeight),
            standardBom: 'current',
          },
        ],
      ),
    ),
);

When(
  '{actor} تلاش می کند مواد اولیه {string} را فقط با وزن استاندارد {string} برای آنالیز استاندارد جاری به جز {string} روش تولید {string} اضافه کند',
  (
    actor: Actor,
    materialName: string,
    weight: string,
    componentName: string,
    miCode: string,
  ) =>
    attemptsInTheBrowser(
      actor,
      AttemptToAddMaterialWithSomeStandardWeights(
        miCode,
        componentName,
        materialName,
        [
          {
            componentName,
            materialName,
            weight: Number(weight),
            standardBom: 'current',
          },
        ],
      ),
    ),
);

Then(
  'پیغام خطای وزن استاندارد برای آنالیز استاندارد قبلی روش تولید {string} نشان داده شود',
  (miCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheStandardWeightErrorIsShownFor(miCode, 'previous'),
    ),
);

// An MI with no standard BOM: no weights dialog.
When(
  '{actor} مواد اولیه {string} را به جز {string} روش تولید {string} اضافه می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, materialName: string, componentName: string, miCode: string) =>
    correctsTheComposition(
      actor,
      CorrectMiComposition.confirming(
        miCode,
        DraftTheMiCompositionChange.addingMaterialToComponent(
          miCode,
          componentName,
          materialName,
        ),
      ),
    ),
);

When(
  '{actor} مواد اولیه {string} را در جز {string} روش تولید {string} با {string} جایگزین می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (
    actor: Actor,
    materialName: string,
    componentName: string,
    miCode: string,
    replacementName: string,
  ) =>
    correctsTheComposition(
      actor,
      CorrectMiComposition.confirming(
        miCode,
        DraftTheMiCompositionChange.replacingMaterial(
          miCode,
          componentName,
          materialName,
          replacementName,
        ),
      ),
    ),
);

When(
  '{actor} جز {string} روش تولید {string} را با جز {string} جایگزین می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (
    actor: Actor,
    componentName: string,
    miCode: string,
    replacementName: string,
  ) =>
    correctsTheComposition(
      actor,
      CorrectMiComposition.confirming(
        miCode,
        DraftTheMiCompositionChange.replacingComponent(
          miCode,
          componentName,
          replacementName,
        ),
      ),
    ),
);

// قانون: در یک اصلاح مدیر سیستم، هر مواد اولیه روش تولیدی که استفاده شده فقط یک بار جایگزین می شود
// (issue #146) — the form can't express two rows replacing one line, so it is the request a client
// would send, over HTTP; the MIs noted first for «ترکیب … تغییر نکرده باشد».

When(
  '{actor} تلاش می کند در یک اصلاح مواد اولیه {string} را در جز {string} روش تولید {string} هم با {string} و هم با {string} جایگزین کند',
  async (
    actor: Actor,
    materialName: string,
    componentName: string,
    miCode: string,
    firstReplacement: string,
    secondReplacement: string,
  ) => {
    await noteEveryMi();
    triedThrough('api');
    return actor.attemptsTo(
      AttemptToReplaceAMaterialTwiceInOneCorrection(
        miCode,
        componentName,
        materialName,
        [firstReplacement, secondReplacement],
      ),
    );
  },
);

Then('پیغام خطای جایگزینی دوباره یک مواد اولیه نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldALineWasReplacedTwice()),
);

// What the corrections leave behind — read over HTTP as the system admin.

Then(
  'وزن استاندارد مواد اولیه {string} جز {string} آنالیز استاندارد قبلی روش تولید {string} برابر {string} باشد',
  (
    materialName: string,
    componentName: string,
    miCode: string,
    weight: string,
  ) =>
    asAnObserver(
      EnsureStandardWeightIs(
        miCode,
        { componentName, materialName, weight: Number(weight) },
        'previous',
      ),
    ),
);

Then(
  'وزن استاندارد مواد اولیه {string} جز {string} آنالیز استاندارد جاری روش تولید {string} برابر {string} باشد',
  (
    materialName: string,
    componentName: string,
    miCode: string,
    weight: string,
  ) =>
    asAnObserver(
      EnsureStandardWeightIs(
        miCode,
        { componentName, materialName, weight: Number(weight) },
        'current',
      ),
    ),
);

Then(
  'مواد اولیه {string} جز {string} آنالیز روزانه {string} بدون وزن اندازه گیری شده باشد',
  (materialName: string, componentName: string, orderNumber: string) =>
    asAnObserver(
      EnsureDailyBomLineIsUnmeasured(orderNumber, componentName, materialName),
    ),
);

const dailyBomWeighs = (
  materialName: string,
  componentName: string,
  orderNumber: string,
  weight: string,
) =>
  asAnObserver(
    EnsureDailyBomWeightIs(orderNumber, {
      componentName,
      materialName,
      weight: Number(weight),
    }),
  );

Then(
  'وزن مواد اولیه {string} جز {string} آنالیز روزانه {string} همچنان {string} باشد',
  dailyBomWeighs,
);

Then(
  'وزن مواد اولیه {string} جز {string} آنالیز روزانه {string} برابر {string} باشد',
  dailyBomWeighs,
);

Then('آنالیز روزانه {string} ویرایش نشده باشد', (orderNumber: string) =>
  asAnObserver(EnsureDailyBomIsUnchanged(orderNumber)),
);

// The daily BOMs rule: «آنالیز های روزانه زیر با کد MI … ثبت شده باشند:» and the review comparison
// are registring-standard-bom's (issue #126), which noted the daily BOMs as registered.
Then(
  'تاریخ ثبت، ثبت کننده و وزن های اندازه گیری شده هر سه آنالیز روزانه تغییر نکرده باشد',
  () =>
    performAsTheSystemAdmin(
      EnsureTheRegistrationsAndMeasuredWeightsOfTheNotedDailyBomsAreUnchanged(),
    ),
);

Then('هر سه آنالیز روزانه همچنان در سیستم ثبت شده باشند', () =>
  performAsTheSystemAdmin(EnsureTheNotedDailyBomsAreStillRegistered()),
);

Then(
  'رویداد ویرایش روش تولید {string} توسط {actorName} با ترکیب قبلی {string} و ترکیب جدید {string} ثبت شده باشد',
  (miCode: string, personaName: string, previous: string, current: string) =>
    performAsTheSystemAdmin(
      EnsureTheMiCompositionCorrectionWasLogged(miCode, personaName, {
        previous,
        current,
      }),
    ),
);

Then(
  'هیچ رویداد ویرایشی برای آنالیز استاندارد {string} و آنالیز روزانه {string} ثبت نشده باشد',
  (miCode: string, orderNumber: string) =>
    performAsTheSystemAdmin(EnsureNoEditWasLoggedFor(miCode, orderNumber)),
);

// ---------------------------------------------------------------------------------------------
// قانون: پس از ثبت موفق روش تولید جدید، تعریف آنالیز استاندارد همان روش تولید به کاربر پیشنهاد می شود
//
// «… روش تولید … را با متراژ استاندارد … ثبت می کند» (above) leaves the offer open.

When('پیشنهاد تعریف آنالیز استاندارد را می پذیرد', () =>
  actorInTheSpotlight().attemptsTo(AcceptTheStandardBomOfferOfTheMi()),
);

When('پیشنهاد تعریف آنالیز استاندارد را رد می کند', () =>
  actorInTheSpotlight().attemptsTo(DeclineTheStandardBomOfferOfTheMi()),
);

Then(
  'فرم ثبت آنالیز استاندارد برای روش تولید {string} باز شود',
  (miCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheStandardBomFormIsOpenForMi(miCode),
    ),
);

Then('روش تولید آن فرم قابل تغییر نباشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheMiOfTheStandardBomFormIsLocked()),
);

When(
  'در آن فرم وزن استاندارد مواد اولیه {string} جز {string} را {string} وارد و ثبت می کند',
  (materialName: string, componentName: string, weight: string) =>
    actorInTheSpotlight().attemptsTo(
      RegisterStandardBomInTheOpenForm(theMiLastSetOutToRegister().miCode, {
        componentName,
        materialName,
        weight: Number(weight),
      }),
    ),
);

// Also registring-standard-bom's (the similar standard BOM's form) — the same dialog.
When('بدون ذخیره از فرم ثبت آنالیز استاندارد انصراف می دهد', () =>
  actorInTheSpotlight().attemptsTo(CancelTheStandardBomForm()),
);

// The MIs are noted first: «روش تولید جدیدی ثبت نشده باشد» compares with them.
When('{actor} فرم ثبت روش تولید جدید را باز می کند', async (actor: Actor) => {
  await noteEveryMi();
  return actor.attemptsTo(OpenNewMiForm());
});

Then('تعریف آنالیز استاندارد به او پیشنهاد نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureNoStandardBomIsOfferedForTheMi()),
);

Then(
  'آنالیز استاندارد {string} با وزن استاندارد مواد اولیه {string} جز {string} برابر {string} در سیستم ثبت شده باشد',
  (
    miCode: string,
    materialName: string,
    componentName: string,
    weight: string,
  ) =>
    asAnObserver(
      EnsureStandardWeightIs(
        miCode,
        { componentName, materialName, weight: Number(weight) },
        'current',
      ),
    ),
);

// ---------------------------------------------------------------------------------------------
// قانون: تعریف روش تولید مشابه … — every action notes the MIs first, so «روش تولید … بدون تغییر …»
// and «روش تولید جدیدی ثبت نشده باشد» compare with how they stood.

When(
  '{actor} تعریف روش تولید مشابه {string} را انتخاب می کند',
  async (actor: Actor, sourceMiCode: string) => {
    await noteEveryMi();
    return actor.attemptsTo(OpenSimilarMiForm(sourceMiCode));
  },
);

Then(
  'فرم ثبت روش تولید جدید برای محصول {string} با متراژ استاندارد {string} باز شود',
  (productName: string, standardLength: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheNewMiFormIsFilledWith(productName, standardLength),
    ),
);

Then(
  'اجزای آن فرم به ترتیب {string} از مواد اولیه {string}، {string} از مواد اولیه {string} و {string} از مواد اولیه {string} باشند',
  (
    first: string,
    firstMaterial: string,
    second: string,
    secondMaterial: string,
    third: string,
    thirdMaterial: string,
  ) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheMiFormComposition([
        oneComponent(first, firstMaterial),
        oneComponent(second, secondMaterial),
        oneComponent(third, thirdMaterial),
      ]),
    ),
);

When(
  '{actor} روش تولید مشابه {string} را با کد MI {string} ثبت می کند',
  async (actor: Actor, sourceMiCode: string, miCode: string) => {
    await noteEveryMi();
    return actor.attemptsTo(RegisterSimilarMi.using(sourceMiCode, miCode));
  },
);

When(
  '{actor} روش تولید مشابه {string} را با کد MI {string} و بدون جز {string} ثبت می کند',
  async (
    actor: Actor,
    sourceMiCode: string,
    miCode: string,
    componentName: string,
  ) => {
    await noteEveryMi();
    return actor.attemptsTo(
      RegisterSimilarMi.using(sourceMiCode, miCode, componentName),
    );
  },
);

When(
  '{actor} تلاش می کند روش تولید مشابه {string} را بدون تغییر کد MI ثبت کند',
  (actor: Actor, sourceMiCode: string) => {
    theMiCodeErrorIsAbout('mi-form');
    return attemptsInTheBrowser(
      actor,
      RegisterSimilarMi.keepingItsMiCode(sourceMiCode),
    );
  },
);

Then(
  'روش تولید {string} با همان اجزا و مواد اولیه روش تولید {string} در سیستم ثبت شده باشد',
  (miCode: string, sourceMiCode: string) =>
    asAnObserver(EnsureMiHasTheCompositionOf(miCode, sourceMiCode)),
);

// «بدون ذخیره از فرم ثبت روش تولید انصراف می دهد» is ./registring-product.steps.ts's (issue #128's
// offer, the same form).

// ---------------------------------------------------------------------------------------------
// Preconditions and refusals only this feature states

Given(
  'آنالیز روزانه {string} با کد MI {string} و وزن مواد اولیه {string} جز {string} برابر {string} ثبت شده باشد',
  (
    orderNumber: string,
    miCode: string,
    materialName: string,
    componentName: string,
    weight: string,
  ) =>
    performAsTheSystemAdmin(
      RegisterDailyBomWeighing(orderNumber, miCode, {
        componentName,
        materialName,
        weight: Number(weight),
      }),
    ),
);

Then(
  'به او گفته شود که {string} در {int} آنالیز استاندارد استفاده شده است',
  (_subject: string, count: number) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheRecordIsUsedIn({ kind: 'standard-bom', count }),
    ),
);

// ---------------------------------------------------------------------------------------------
// Issue #147 — the System Admin's full correction of an MI in use: its MI code, its product and
// removing a component or a material, each confirmed in issue #110's dialog, which first says what
// the correction affects (design `2026-12-08-system-admin-full-mi-correction-design.md`).
//
// Doors: every active `When` drives the MI's edit form and the stacked confirmation
// (`mi-full-correction.ts`); the passive removal is the `PATCH` a client would send; every fact is
// read over HTTP by an observer, except «… در داشبورد، گزارش … و خروجی اکسل آن …», which reads the
// three pages a visitor reads. A confirmed correction notes the audit log first («رویدادهای قبلی
// تغییر نکرده باشند»); a declined one notes the MIs, the standard BOM and the daily BOMs («… ویرایش
// نشده باشد»); the one left unconfirmed notes the MIs («… تا تایید او ویرایش نشده باشد»).

const correctsTheMi = async (
  actor: Actor,
  miCode: string,
  ...changes: Activity[]
): Promise<void> => {
  await performAsTheSystemAdmin(NoteTheAuditLogBeforeTheCorrection());
  return actor.attemptsTo(CorrectTheMi.confirming(miCode, ...changes));
};

const declinesTheCorrection = async (
  actor: Actor,
  miCode: string,
  ...changes: Activity[]
): Promise<void> => {
  await noteEveryMi();
  await performAsTheSystemAdmin(
    NoteTheStandardBom(miCode),
    NoteEveryDailyBom(),
  );
  return actor.attemptsTo(CorrectTheMi.withoutConfirming(miCode, ...changes));
};

When(
  '{actor} کد MI روش تولید {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, miCode: string, newMiCode: string) =>
    correctsTheMi(actor, miCode, ChangeInTheMiForm.miCodeTo(newMiCode)),
);

When(
  '{actor} محصول روش تولید {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, miCode: string, productName: string) =>
    correctsTheMi(actor, miCode, ChangeInTheMiForm.productTo(productName)),
);

When(
  '{actor} مواد اولیه {string} را از جز {string} روش تولید {string} حذف می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, materialName: string, componentName: string, miCode: string) =>
    correctsTheMi(
      actor,
      miCode,
      ChangeInTheMiForm.removingMaterial(componentName, materialName),
    ),
);

When(
  '{actor} جز {string} را از روش تولید {string} حذف می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, componentName: string, miCode: string) =>
    correctsTheMi(
      actor,
      miCode,
      ChangeInTheMiForm.removingComponent(componentName),
    ),
);

When(
  '{actor} در یک اصلاح کد MI روش تولید {string} را به {string} تغییر می دهد و مواد اولیه {string} را از جز {string} آن حذف می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (
    actor: Actor,
    miCode: string,
    newMiCode: string,
    materialName: string,
    componentName: string,
  ) =>
    correctsTheMi(
      actor,
      miCode,
      ChangeInTheMiForm.miCodeTo(newMiCode),
      ChangeInTheMiForm.removingMaterial(componentName, materialName),
    ),
);

When(
  '{actor} کد MI روش تولید {string} را به {string} تغییر می دهد اما اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند',
  (actor: Actor, miCode: string, newMiCode: string) =>
    declinesTheCorrection(actor, miCode, ChangeInTheMiForm.miCodeTo(newMiCode)),
);

When(
  '{actor} محصول روش تولید {string} را به {string} تغییر می دهد اما اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند',
  (actor: Actor, miCode: string, productName: string) =>
    declinesTheCorrection(
      actor,
      miCode,
      ChangeInTheMiForm.productTo(productName),
    ),
);

When(
  '{actor} مواد اولیه {string} را از جز {string} روش تولید {string} حذف می کند اما اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند',
  (actor: Actor, materialName: string, componentName: string, miCode: string) =>
    declinesTheCorrection(
      actor,
      miCode,
      ChangeInTheMiForm.removingMaterial(componentName, materialName),
    ),
);

// «گفتن سوابق اثرپذیر پیش از تایید» — submitted, the confirmation left open for the `Then`s.
When(
  '{actor} کد MI روش تولید {string} را به {string} تغییر می دهد',
  async (actor: Actor, miCode: string, newMiCode: string) => {
    await noteEveryMi();
    return actor.attemptsTo(
      CorrectTheMi.leavingTheConfirmationOpen(
        miCode,
        ChangeInTheMiForm.miCodeTo(newMiCode),
      ),
    );
  },
);

Then(
  'پیش از تایید به او گفته شود که این اصلاح روی {int} آنالیز استاندارد، {int} سفارش {string} و {int} آنالیز روزانه {string}، {string} اثر می گذارد',
  (
    standardBomCount: number,
    orderCount: number,
    orderNumber: string,
    dailyBomCount: number,
    firstDailyBom: string,
    secondDailyBom: string,
  ) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldWhatTheCorrectionAffects({
        standardBomCount,
        orderCount,
        orderNumbers: [orderNumber],
        dailyBomCount,
        dailyBomOrderNumbers: [firstDailyBom, secondDailyBom],
      }),
    ),
);

Then('روش تولید {string} تا تایید او ویرایش نشده باشد', (miCode: string) =>
  asAnObserver(EnsureMiIsAsNoted(miCode)),
);

// The passive removal, and the daily BOM registered after it.

Given(
  '{actorName} مواد اولیه {string} را از جز {string} روش تولید {string} حذف کرده باشد',
  (
    personaName: string,
    materialName: string,
    componentName: string,
    miCode: string,
  ) =>
    keepingTheSpotlight(() =>
      actorCalled(personaName).attemptsTo(
        LogInAsPersona(personaName),
        RemoveFromTheMiComposition.viaApiUsing(
          miCode,
          componentName,
          materialName,
        ),
      ),
    ),
);

// The order is the registration's precondition, defined by the System Admin unless it is (issue
// #101); the form's sign-in reads the credentials a login noted, hence the login unless they are,
// and the spotlight put back on the actor, since provisioning a persona borrows یاشار.
When(
  '{actor} آنالیز روزانه {string} را با کد MI {string} ثبت می کند',
  async (actor: Actor, orderNumber: string, miCode: string) => {
    const standardBom = theStandardBomRegisteredWithMiCode(miCode);
    const details = freshBomDetailsFor(standardBom, [], { orderNumber });
    rememberAttempt<NewBomDetails>(details);
    await defineOrderAsTheSystemAdminUnlessDefined(orderNumber, [miCode]);
    await actor.attemptsTo(
      LogInAsPersonaUnlessLoggedIn(actor.name),
      RegisterBom.using(standardBom, details),
    );
    actorCalled(actor.name);
  },
);

// Facts — read over HTTP by an observer.

Then(
  'روش تولید {string} برای محصول {string} در سیستم ثبت شده باشد',
  (miCode: string, productName: string) =>
    asAnObserver(EnsureMiIsRegisteredWith(miCode, { productName })),
);

Then('روش تولیدی با کد MI {string} در سیستم نباشد', (miCode: string) =>
  asAnObserver(EnsureNoMiHasCode(miCode)),
);

Then(
  'سفارش {string} کد MI {string} داشته باشد',
  (orderNumber: string, miCode: string) =>
    asAnObserver(EnsureOrderHoldsExactly(orderNumber, [miCode])),
);

Then(
  'آنالیز استاندارد روش تولید {string} کد MI {string} داشته باشد',
  (miCode: string, expectedMiCode: string) =>
    asAnObserver(EnsureStandardBomOfMiHasMiCode(miCode, expectedMiCode)),
);

Then(
  'آنالیز روزانه {string} کد MI {string} داشته باشد',
  (orderNumber: string, miCode: string) =>
    asAnObserver(EnsureDailyBomHasMiCode(orderNumber, miCode)),
);

Then(
  'آنالیز استاندارد {string} برای محصول {string} باشد',
  (miCode: string, productName: string) =>
    asAnObserver(EnsureStandardBomBelongsToProduct(miCode, productName)),
);

Then(
  'آنالیز روزانه {string} برای محصول {string} باشد',
  (orderNumber: string, productName: string) =>
    asAnObserver(EnsureDailyBomBelongsToProduct(orderNumber, productName)),
);

Then(
  'آنالیز روزانه {string} در داشبورد، گزارش آنالیز های روزانه و خروجی اکسل آن زیر محصول {string} دیده شود',
  (orderNumber: string, productName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheDailyBomIsSeenUnderProduct(orderNumber, productName),
    ),
);

Then(
  'جز {string} روش تولید {string} فقط از مواد اولیه {string} باشد',
  (componentName: string, miCode: string, materialName: string) =>
    asAnObserver(
      EnsureMiComponentIsMadeOf(miCode, componentName, [materialName]),
    ),
);

Then(
  'جز {string} آنالیز استاندارد {string} مواد اولیه {string} نداشته باشد',
  (componentName: string, miCode: string, materialName: string) =>
    asAnObserver(
      EnsureStandardBomComponentLacksMaterial(
        miCode,
        componentName,
        materialName,
      ),
    ),
);

Then(
  'آنالیز استاندارد {string} جز {string} نداشته باشد',
  (miCode: string, componentName: string) =>
    asAnObserver(EnsureStandardBomLacksComponent(miCode, componentName)),
);

Then(
  'جز {string} آنالیز روزانه {string} فقط از مواد اولیه {string} باشد',
  (componentName: string, orderNumber: string, materialName: string) =>
    asAnObserver(
      EnsureDailyBomComponentIsMadeOf(orderNumber, componentName, [
        materialName,
      ]),
    ),
);

// The audit log — read as the System Admin.

Then(
  'فقط یک رویداد ویرایش روش تولید {string} توسط {actorName} ثبت شده باشد',
  (miCode: string, personaName: string) =>
    performAsTheSystemAdmin(
      EnsureOnlyOneMiCorrectionWasLogged(miCode, personaName),
    ),
);

Then(
  'آن رویداد کد MI قبلی {string} و کد MI جدید {string} را داشته باشد',
  (previousValue: string, newValue: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureThatMiCorrectionEntryRecords({
        field: 'miCode',
        previousValue,
        newValue,
      }),
    ),
);

Then(
  'آن رویداد ترکیب قبلی {string} و ترکیب جدید {string} را داشته باشد',
  (previousValue: string, newValue: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureThatMiCorrectionEntryRecords({
        field: 'component',
        previousValue,
        newValue,
      }),
    ),
);

Then(
  'رویداد ویرایش روش تولید {string} توسط {actorName} با محصول قبلی {string} و محصول جدید {string} ثبت شده باشد',
  (
    miCode: string,
    personaName: string,
    previousValue: string,
    newValue: string,
  ) =>
    performAsTheSystemAdmin(
      EnsureTheMiCorrectionWasLogged(miCode, personaName, {
        field: 'productName',
        previousValue,
        newValue,
      }),
    ),
);
