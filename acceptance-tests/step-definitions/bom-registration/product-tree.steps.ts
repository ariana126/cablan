import { Before, BeforeStep, Given, Then, When } from '@cucumber/cucumber';
import {
  Activity,
  Actor,
  actorCalled,
  actorInTheSpotlight,
} from '@serenity-js/core';
import {
  performAsAnObserverOtherThanTheActor,
  performAsTheSystemAdmin,
} from '../../screenplay/common/observer';
import { triedThrough } from '../../screenplay/common/refusal-door-context';
import {
  EnsureFolderIsRegistered,
  EnsureFolderIsNotRegistered,
  EnsureFolderHoldsFolderAndProduct,
  EnsureNoNewFolderWasRegistered,
  EnsureNoNewProductWasRegistered,
  EnsureNoNewProductNamedWasRegistered,
  EnsureProductFullCodeIs,
  EnsureProductIsAtTheRootWithCode,
  EnsureTheProductOfTheScenarioHasFullCode,
  EnsureTheProductOfTheScenarioEndsWithCode,
  EnsureThereIsAProductWithFullName,
  EnsureNoOtherProductNamedWasRegistered,
  EnsureProductAtIsPathNamed,
  EnsureTheFullNameOfProductAt,
  EnsureTreeProductIsStillAt,
  EnsureTreeProductIsUnchangedSinceNoted,
  EnsureToldTheFullNameIsTaken,
  EnsureToldTheNameIsTaken,
  EnsureToldTheCodeIsTaken,
  EnsureToldAProductCannotHaveChildren,
  EnsureToldTheCodeMayNotHoldASlash,
  EnsureToldTheFieldIsEmpty,
  EnsureProductHasNoStandardBomInTheTree,
  forgetTheProductTreeNotes,
  NoteTheProductTree,
  NoteTheTreeProduct,
  PlaceProductInTheTree,
  RegisterFolderAt,
  RegisterFolderPath,
  RegisterFolderIn,
  RegisterProductsAtTheRoot,
} from '../../screenplay/bom-registration/product-tree';
import {
  AttemptToDeleteFolder,
  AttemptToMoveFolder,
  AttemptToRegisterFolder,
  AttemptToEditFolder,
  CancelTheFolderDeletion,
  ChooseToDeleteFolder,
  ConfirmTheFolderDeletion,
  EditFolder,
  EnsureFolderIsStillIn,
  EnsureFolderIsUnchangedSinceNoted,
  EnsureFolderAndItsSubfoldersAreGone,
  EnsureNoFolderOfThePathWasDeleted,
  EnsureToldAFolderCannotMoveIntoItself,
  EnsureToldHowManyFoldersWillBeDeleted,
  EnsureToldTheFolderHoldsAProduct,
  EnsureToldTheFolderHoldsAProductInUse,
  forgetTheNotedFolders,
  MoveFolder,
  NoteTheFolder,
  RegisterFolder,
} from '../../screenplay/bom-registration/product-folders';
import {
  AttemptToChangeTreeProduct,
  AttemptToRegisterProductInTheTree,
  ChangeTheCodeOfProduct,
  MoveProduct,
  RegisterProductInTheTree,
} from '../../screenplay/bom-registration/product-tree-products';
import {
  EnsureOnlyTheseProductsAreShown,
  EnsureOnlyTheProductAndItsFoldersAreShown,
  EnsureTheDailyBomListShowsTheProductOf,
  EnsureTheExportedRowShowsTheProductOf,
  EnsureTheStandardBomPickerOffers,
  ExportTheDailyBomList,
  SearchTheProductTree,
  SearchTheStandardBomProductPicker,
  ViewTheDailyBomList,
} from '../../screenplay/bom-registration/product-tree-search';
import {
  CorrectFolder,
  EnsureStandardAndDailyBomBelongToProductWithCode,
  EnsureStandardAndDailyBomShowFullCode,
  EnsureStandardBomBelongsToProduct,
  MoveProductInUse,
} from '../../screenplay/bom-registration/product-tree-correction';
import {
  RegisterLegacyProducts,
  RegisterLegacyStandardBom,
  SetUpTheProductTree,
} from '../../screenplay/bom-registration/product-tree-carry-over';
import { RegisterStandardBomForProductNamed } from '../../screenplay/bom-registration/record-dependencies';
import { DeclineTheCorrection } from '../../screenplay/common/correction-confirmation';
import {
  ChangeTheNamingOfProduct,
  CorrectTheNamingOfProduct,
  SetUpManualNaming,
} from '../../screenplay/bom-registration/product-naming';
import { CorrectProduct } from '../../screenplay/bom-registration/record-correction';

/**
 * product-tree.feature — products filed in a tree of folders (design
 * `docs/superpowers/specs/2026-11-28-product-tree-design.md`). A path is written «A › B › C»; a
 * product is named by its full path, a folder by its own.
 *
 * Doors: the active, plain-voiced `When`s drive `/products` (and, for the display rule, the
 * standard BOM form, `/boms` and its export); every «تلاش …», every precondition and every fact
 * goes over the API. Preconditions are made by یاشار; facts are read by an observer other than
 * the actor (`performAsAnObserverOtherThanTheActor`), so the actor's last response survives for
 * «پیغام خطای …» / «به او گفته شود …». Every attempt notes the tree first (as یاشار), so «…
 * ثبت نشده باشد» / «… تغییر نکرده باشد» compare with how it stood.
 */

Before(() => {
  forgetTheProductTreeNotes();
  forgetTheNotedFolders();
});

/** Whether the running step states an outcome (keyword «انتظار می رود», or «و» after it). Several
 * sentences here are a precondition after a `Given` and an outcome after a `Then`. */
let theStepStatesAnOutcome = false;
BeforeStep(({ pickleStep }) => {
  theStepStatesAnOutcome = String(pickleStep.type) === 'Outcome';
});

const asTheSystemAdmin = performAsTheSystemAdmin;
const asAnObserver = performAsAnObserverOtherThanTheActor;

/** Every «تلاش …» of this feature goes over the API; the tree is noted first. */
const attempts = async (actor: Actor, attempt: Activity) => {
  await asTheSystemAdmin(NoteTheProductTree());
  triedThrough('api');
  actorCalled(actor.name);
  return actor.attemptsTo(attempt);
};

// ---------------------------------------------------------------------------------------------
// Preconditions

Given(
  'اینکه مسیر پوشه های {string} با کدهای {string} در سیستم ثبت شده باشد',
  (path: string, codes: string) =>
    asTheSystemAdmin(RegisterFolderPath(path, codes)),
);

Given('اینکه مسیر پوشه های {string} در سیستم ثبت شده باشد', (path: string) =>
  asTheSystemAdmin(RegisterFolderPath(path)),
);

Given('اینکه پوشه {string} در سیستم ثبت شده باشد', (path: string) =>
  asTheSystemAdmin(RegisterFolderPath(path)),
);

// A precondition after a `Given` («و پوشه "کواکسیال" در سیستم ثبت شده باشد»), an outcome after a
// `Then` («انتظار می رود پوشه "کواکسیال › مس" در سیستم ثبت شده باشد»).
Then('پوشه {string} در سیستم ثبت شده باشد', (path: string) =>
  theStepStatesAnOutcome
    ? asAnObserver(EnsureFolderIsRegistered(path))
    : asTheSystemAdmin(RegisterFolderPath(path)),
);

Then(
  'پوشه {string} با کد {string} در سیستم ثبت شده باشد',
  (path: string, code: string) =>
    theStepStatesAnOutcome
      ? asAnObserver(EnsureFolderIsRegistered(path, code))
      : asTheSystemAdmin(RegisterFolderAt(path, code)),
);

const folderWithCodeIn = (name: string, code: string, parentPath: string) =>
  asTheSystemAdmin(RegisterFolderIn(parentPath, name, code));

Given(
  'اینکه پوشه {string} با کد {string} در پوشه {string} ثبت شده باشد',
  folderWithCodeIn,
);

// Explicit parameters, never a rest parameter: Cucumber checks a step function's arity through
// `Function.length`, which does not count `...rest`.
const productWithCodeIn = (name: string, code: string, folderPath: string) =>
  asTheSystemAdmin(PlaceProductInTheTree.in(folderPath, name, code));

const productIn = (name: string, folderPath: string) =>
  asTheSystemAdmin(PlaceProductInTheTree.in(folderPath, name));

Given(
  'اینکه محصول {string} با کد {string} در پوشه {string} ثبت شده باشد',
  productWithCodeIn,
);

Given(
  'محصول {string} با کد {string} در پوشه {string} ثبت شده باشد',
  productWithCodeIn,
);

Given('اینکه محصول {string} در پوشه {string} ثبت شده باشد', productIn);

const productWithFullCode = (path: string, fullCode: string) =>
  asTheSystemAdmin(PlaceProductInTheTree.atPathWithFullCode(path, fullCode));

Given(
  'اینکه محصول {string} با کد کامل {string} در سیستم ثبت شده باشد',
  productWithFullCode,
);

Given(
  'محصول {string} با کد کامل {string} در سیستم ثبت شده باشد',
  productWithFullCode,
);

/** A product at `path` (with `code` its own, or `fullCode` its path's), then standard BOM
 * `miCode` for it. */
const standardBomForTreeProduct = async (
  miCode: string,
  placement: Activity,
  path: string,
) => {
  await asTheSystemAdmin(placement);
  return asTheSystemAdmin(RegisterStandardBomForProductNamed(path, miCode));
};

const standardBomForProductWithCode = (
  miCode: string,
  path: string,
  code: string,
) =>
  standardBomForTreeProduct(
    miCode,
    PlaceProductInTheTree.atPath(path, code),
    path,
  );

Given(
  'اینکه آنالیز استاندارد {string} برای محصول {string} با کد {string} ثبت شده باشد',
  standardBomForProductWithCode,
);

Given(
  'آنالیز استاندارد {string} برای محصول {string} با کد {string} ثبت شده باشد',
  standardBomForProductWithCode,
);

Given(
  'آنالیز استاندارد {string} برای محصول {string} با کد {string} در ریشه درخت ثبت شده باشد',
  standardBomForProductWithCode,
);

Given(
  'اینکه آنالیز استاندارد {string} برای محصول {string} با کد کامل {string} ثبت شده باشد',
  (miCode: string, path: string, fullCode: string) =>
    standardBomForTreeProduct(
      miCode,
      PlaceProductInTheTree.atPathWithFullCode(path, fullCode),
      path,
    ),
);

// Checked, not arranged: no step before it registers one.
Given('برای آن محصول هیچ آنالیز استانداردی ثبت نشده باشد', () =>
  asTheSystemAdmin(EnsureProductHasNoStandardBomInTheTree()),
);

Given(
  'اینکه محصولات {string} با کد {string} و {string} با کد {string} در ریشه درخت باشند',
  (first: string, firstCode: string, second: string, secondCode: string) =>
    asTheSystemAdmin(
      RegisterProductsAtTheRoot([
        { name: first, code: firstCode },
        { name: second, code: secondCode },
      ]),
    ),
);

// ---------------------------------------------------------------------------------------------
// قانون: نام کامل … و کد کامل … / یک پوشه … چند پوشه و چند محصول — registering in the browser

When(
  '{actor} محصول {string} با کد {string} را در پوشه {string} ثبت می کند',
  (actor: Actor, name: string, code: string, folderPath: string) =>
    actor.attemptsTo(RegisterProductInTheTree.using(folderPath, name, code)),
);

When(
  '{actor} محصول {string} با کد {string} را در ریشه درخت ثبت می کند',
  (actor: Actor, name: string, code: string) =>
    actor.attemptsTo(RegisterProductInTheTree.using('', name, code)),
);

When(
  '{actor} محصول {string} را در پوشه {string} ثبت می کند',
  (actor: Actor, name: string, folderPath: string) =>
    actor.attemptsTo(RegisterProductInTheTree.using(folderPath, name)),
);

// «پوشه "مس" را در پوشه "کواکسیال"» names a parent no step registered: it is made true first.
When(
  '{actor} پوشه {string} را در پوشه {string} ثبت می کند',
  async (actor: Actor, name: string, parentPath: string) => {
    await asTheSystemAdmin(RegisterFolderPath(parentPath));
    return actor.attemptsTo(RegisterFolder.using(parentPath, name));
  },
);

When(
  '{actor} پوشه {string} با کد {string} را در پوشه {string} ثبت می کند',
  async (actor: Actor, name: string, code: string, parentPath: string) => {
    await asTheSystemAdmin(RegisterFolderPath(parentPath));
    return actor.attemptsTo(RegisterFolder.using(parentPath, name, code));
  },
);

When(
  '{actor} پوشه {string} با کد {string} را در ریشه درخت ثبت می کند',
  (actor: Actor, name: string, code: string) =>
    actor.attemptsTo(RegisterFolder.using('', name, code)),
);

When(
  '{actor} پوشه {string} را در ریشه درخت ثبت می کند',
  (actor: Actor, name: string) =>
    actor.attemptsTo(RegisterFolder.using('', name)),
);

Then('نام کامل محصول {string} باشد', (fullName: string) =>
  asAnObserver(EnsureThereIsAProductWithFullName(fullName)),
);

Then('نام کامل محصول همچنان {string} باشد', (fullName: string) =>
  asAnObserver(EnsureThereIsAProductWithFullName(fullName)),
);

Then('کد کامل آن {string} باشد', (fullCode: string) =>
  asAnObserver(EnsureTheProductOfTheScenarioHasFullCode(fullCode)),
);

Then(
  'پوشه {string} شامل پوشه {string} و محصول {string} باشد',
  (path: string, folderName: string, productName: string) =>
    asAnObserver(
      EnsureFolderHoldsFolderAndProduct(path, folderName, productName),
    ),
);

// ---------------------------------------------------------------------------------------------
// The «تلاش …» registrations — over the API

When(
  '{actor} تلاش می کند پوشه ای زیر محصول {string} ثبت کند',
  (actor: Actor, productPath: string) =>
    attempts(actor, AttemptToRegisterFolder.underProduct(productPath)),
);

When(
  '{actor} تلاش می کند پوشه {string} با کد {string} را در پوشه {string} ثبت کند',
  (actor: Actor, name: string, code: string, parentPath: string) =>
    attempts(actor, AttemptToRegisterFolder.in(parentPath, name, code)),
);

When(
  '{actor} تلاش می کند پوشه {string} با کد {string} را در ریشه درخت ثبت کند',
  (actor: Actor, name: string, code: string) =>
    attempts(actor, AttemptToRegisterFolder.in('', name, code)),
);

When(
  '{actor} تلاش می کند پوشه با نام {string} و کد {string} را در ریشه درخت ثبت کند',
  (actor: Actor, name: string, code: string) =>
    attempts(actor, AttemptToRegisterFolder.in('', name, code)),
);

When(
  '{actor} تلاش می کند پوشه {string} را در ریشه درخت ثبت کند',
  (actor: Actor, name: string) =>
    attempts(actor, AttemptToRegisterFolder.in('', name)),
);

When(
  '{actor} تلاش می کند محصول {string} با کد {string} را در پوشه {string} ثبت کند',
  (actor: Actor, name: string, code: string, folderPath: string) =>
    attempts(actor, AttemptToRegisterProductInTheTree(folderPath, name, code)),
);

When(
  '{actor} تلاش می کند محصول {string} را در پوشه {string} ثبت کند',
  (actor: Actor, name: string, folderPath: string) =>
    attempts(actor, AttemptToRegisterProductInTheTree(folderPath, name)),
);

When(
  '{actor} تلاش می کند محصول با نام {string} و کد {string} را در ریشه درخت ثبت کند',
  (actor: Actor, name: string, code: string) =>
    attempts(actor, AttemptToRegisterProductInTheTree('', name, code)),
);

Then('پوشه ای ثبت نشده باشد', () =>
  asAnObserver(EnsureNoNewFolderWasRegistered()),
);

Then('پوشه دیگری ثبت نشده باشد', () =>
  asAnObserver(EnsureNoNewFolderWasRegistered()),
);

Then('هیچ پوشه جدیدی ثبت نشده باشد', () =>
  asAnObserver(EnsureNoNewFolderWasRegistered()),
);

Then('پوشه {string} ثبت نشده باشد', (path: string) =>
  asAnObserver(
    EnsureFolderIsNotRegistered(path),
    EnsureNoNewFolderWasRegistered(),
  ),
);

Then('محصول دیگری ثبت نشده باشد', () =>
  asAnObserver(EnsureNoNewProductWasRegistered()),
);

Then('هیچ محصول جدیدی ثبت نشده باشد', () =>
  asAnObserver(EnsureNoNewProductWasRegistered()),
);

Then('محصول {string} ثبت نشده باشد', (name: string) =>
  asAnObserver(EnsureNoNewProductNamedWasRegistered(name)),
);

Then('پیغام خطای عدم امکان زیرمجموعه برای محصول نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldAProductCannotHaveChildren()),
);

// Said after an API attempt (this feature's «تلاش …») and after a browser one (registring-product's
// similar product in the same folder) — `common/refusal-door-context.ts`, set by every owning step.
Then('پیغام خطای تکراری بودن نام نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheNameIsTaken()),
);

Then('پیغام خطای تکراری بودن کد نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheCodeIsTaken()),
);

Then(
  'به او گفته شود که نام کامل {string} قبلا برای محصول دیگری ثبت شده است',
  (fullName: string) =>
    actorInTheSpotlight().attemptsTo(EnsureToldTheFullNameIsTaken(fullName)),
);

// «/» is escaped: in a Cucumber expression a bare `/` is alternation.
Then('پیغام خطای مجاز نبودن «\\/» در کد نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheCodeMayNotHoldASlash()),
);

Then('پیغام خطای خالی بودن نام نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheFieldIsEmpty('name')),
);

Then('پیغام خطای خالی بودن کد نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheFieldIsEmpty('code')),
);

// ---------------------------------------------------------------------------------------------
// قانون: تا وقتی محصولی آنالیز استاندارد ندارد … ویرایش … جابجا

// The product is noted first: «کد کامل آن محصول …» is about it.
When(
  '{actor} کد محصول {string} را به {string} تغییر می دهد',
  async (actor: Actor, path: string, code: string) => {
    await asTheSystemAdmin(NoteTheTreeProduct(path));
    return actor.attemptsTo(ChangeTheCodeOfProduct.using(path, code));
  },
);

Then('کد کامل آن محصول با کد {string} تمام شود', (code: string) =>
  asAnObserver(EnsureTheProductOfTheScenarioEndsWithCode(code)),
);

When(
  '{actor} محصول {string} را به پوشه {string} منتقل می کند',
  (actor: Actor, path: string, destinationPath: string) =>
    actor.attemptsTo(MoveProduct.using(path, destinationPath)),
);

// The rename attempt of this outline is registring-product's «… تلاش می کند نام محصول … را به …
// تغییر دهد» (issue #94, through the browser); the code and the move attempts go over the API.
When(
  '{actor} تلاش می کند کد محصول {string} را به {string} تغییر دهد',
  async (actor: Actor, path: string, code: string) => {
    await asTheSystemAdmin(NoteTheTreeProduct(path));
    return attempts(actor, AttemptToChangeTreeProduct.code(path, code));
  },
);

When(
  '{actor} تلاش می کند محصول {string} را به پوشه {string} منتقل کند',
  async (actor: Actor, path: string, destinationPath: string) => {
    await asTheSystemAdmin(NoteTheTreeProduct(path));
    return attempts(
      actor,
      AttemptToChangeTreeProduct.folder(path, destinationPath),
    );
  },
);

When(
  '{actor} تلاش می کند نام محصول {string} را به {string} تغییر دهد و اعمال آن را تایید کند',
  async (actor: Actor, path: string, newName: string) => {
    await asTheSystemAdmin(NoteTheTreeProduct(path));
    return attempts(
      actor,
      AttemptToChangeTreeProduct.nameWithTheCorrectionApplied(path, newName),
    );
  },
);

Then('محصول {string} تغییر نکرده باشد', (path: string) =>
  asAnObserver(EnsureTreeProductIsUnchangedSinceNoted(path)),
);

// قانون: مدیریت و مدیر کارخانه … فقط مدیر سیستم محصول را به پوشه دیگری منتقل می کند (issue #137).
// The attempt is «… تلاش می کند محصول … را به پوشه … منتقل کند» above (`PATCH products/:id` with
// `folderId`, 403 for a non-admin); every other `PATCH products/:id` in the suite omits `folderId`,
// which the backend reads as "stays where it is", so a non-admin edit is never taken for a move.
Then('محصول {string} همچنان در سیستم ثبت شده باشد', (path: string) =>
  asAnObserver(EnsureTreeProductIsStillAt(path)),
);

// ---------------------------------------------------------------------------------------------
// قانون: تا وقتی هیچ محصول دارای آنالیز استاندارد زیر یک پوشه نیست … — folders

When(
  '{actor} نام پوشه {string} را به {string} تغییر می دهد',
  (actor: Actor, path: string, newName: string) =>
    actor.attemptsTo(EditFolder.using(path, { name: newName })),
);

When(
  '{actor} پوشه {string} را به پوشه {string} منتقل می کند',
  (actor: Actor, path: string, destinationPath: string) =>
    actor.attemptsTo(MoveFolder.using(path, destinationPath)),
);

When(
  '{actor} تلاش می کند نام پوشه {string} را به {string} تغییر دهد',
  async (actor: Actor, path: string, newName: string) => {
    await asTheSystemAdmin(NoteTheFolder(path));
    return attempts(actor, AttemptToEditFolder(path, { name: newName }));
  },
);

When(
  '{actor} تلاش می کند کد پوشه {string} را به {string} تغییر دهد',
  async (actor: Actor, path: string, code: string) => {
    await asTheSystemAdmin(NoteTheFolder(path));
    return attempts(actor, AttemptToEditFolder(path, { code }));
  },
);

When(
  '{actor} تلاش می کند پوشه {string} را به پوشه {string} منتقل کند',
  async (actor: Actor, path: string, destinationPath: string) => {
    await asTheSystemAdmin(NoteTheFolder(path));
    return attempts(actor, AttemptToMoveFolder(path, destinationPath));
  },
);

Then('پوشه {string} تغییر نکرده باشد', (path: string) =>
  asAnObserver(EnsureFolderIsUnchangedSinceNoted(path)),
);

Then(
  'پوشه {string} همچنان در پوشه {string} باشد',
  (path: string, parentPath: string) =>
    asAnObserver(EnsureFolderIsStillIn(path, parentPath)),
);

Then('پوشه {string} همچنان در ریشه درخت باشد', (path: string) =>
  asAnObserver(EnsureFolderIsStillIn(path, '')),
);

Then(
  'به او گفته شود که محصول {string} زیر این پوشه در {int} آنالیز استاندارد {string} استفاده شده است',
  (productFullName: string, count: number, miCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheFolderHoldsAProductInUse(productFullName, count, miCode),
    ),
);

Then('پیغام خطای عدم امکان انتقال پوشه به زیرمجموعه خودش نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldAFolderCannotMoveIntoItself()),
);

// ---------------------------------------------------------------------------------------------
// قانون: پوشه همراه با تمام زیرپوشه هایش فقط وقتی حذف می شود که هیچ محصولی زیر آن نباشد

When(
  '{actor} حذف پوشه {string} را انتخاب می کند',
  async (actor: Actor, path: string) => {
    await asTheSystemAdmin(NoteTheProductTree());
    return actor.attemptsTo(ChooseToDeleteFolder(path));
  },
);

Then('به او گفته شود که {int} پوشه حذف خواهند شد', (count: number) =>
  actorInTheSpotlight().attemptsTo(
    EnsureToldHowManyFoldersWillBeDeleted(count),
  ),
);

// One sentence, an action and its outcome: «اگر حذف را تایید کند، …» confirms, then checks.
Then(
  'اگر حذف را تایید کند، پوشه {string} و تمام زیرپوشه های آن حذف شده باشند',
  async (path: string) => {
    await actorInTheSpotlight().attemptsTo(ConfirmTheFolderDeletion());
    return asAnObserver(EnsureFolderAndItsSubfoldersAreGone(path));
  },
);

When('از تایید حذف انصراف می دهد', () =>
  actorInTheSpotlight().attemptsTo(CancelTheFolderDeletion()),
);

Then('پوشه {string} همچنان در سیستم ثبت شده باشد', (path: string) =>
  asAnObserver(EnsureFolderIsRegistered(path)),
);

// «تلاش کاربر بدون دسترسی برای تغییر پوشه» (issue #137): after a refused rename, recode, move or
// delete the folder is still at that path with that code. «پیغام خطای عدم دسترسی …» is
// step-definitions/common.steps.ts's.
Then(
  'پوشه {string} با کد {string} همچنان در سیستم ثبت شده باشد',
  (path: string, code: string) =>
    asAnObserver(EnsureFolderIsRegistered(path, code)),
);

When(
  '{actor} تلاش می کند پوشه {string} را حذف کند',
  (actor: Actor, path: string) => attempts(actor, AttemptToDeleteFolder(path)),
);

Then('هیچ پوشه ای از مسیر {string} حذف نشده باشد', (path: string) =>
  asAnObserver(EnsureNoFolderOfThePathWasDeleted(path)),
);

Then(
  'به او گفته شود که محصول {string} زیر این پوشه ثبت شده است',
  (productFullName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheFolderHoldsAProduct(productFullName),
    ),
);

// ---------------------------------------------------------------------------------------------
// قانون: مدیر سیستم … اصلاح … (issue #110's confirmation, in the browser)
//
// «آنالیز روزانه … بر اساس آنالیز استاندارد … ثبت شده باشد» and «یاشار نام محصول … را به … تغییر
// می دهد و اعمال آن … را تایید می کند» are registring-product's (issue #110).

When(
  '{actor} کد پوشه {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, path: string, code: string) =>
    actor.attemptsTo(CorrectFolder.using(path, { code })),
);

When('اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند', () =>
  actorInTheSpotlight().attemptsTo(DeclineTheCorrection()),
);

Then('کد کامل محصول {string} {string} باشد', (path: string, fullCode: string) =>
  asAnObserver(EnsureProductFullCodeIs(path, fullCode)),
);

Then(
  'آنالیز استاندارد {string} و آنالیز روزانه {string} کد کامل محصول را {string} نشان دهند',
  (miCode: string, orderNumber: string, fullCode: string) =>
    asAnObserver(
      EnsureStandardAndDailyBomShowFullCode(miCode, orderNumber, fullCode),
    ),
);

Then(
  'آنالیز استاندارد {string} مربوط به محصول {string} باشد',
  (miCode: string, fullName: string) =>
    asAnObserver(EnsureStandardBomBelongsToProduct(miCode, fullName)),
);

When(
  '{actor} محصول {string} را به پوشه {string} منتقل می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, path: string, destinationPath: string) =>
    actor.attemptsTo(MoveProductInUse.using(path, destinationPath)),
);

Then(
  'آنالیز استاندارد {string} و آنالیز روزانه {string} مربوط به محصول {string} با کد {string} باشند',
  (miCode: string, orderNumber: string, fullName: string, fullCode: string) =>
    asAnObserver(
      EnsureStandardAndDailyBomBelongToProductWithCode(
        miCode,
        orderNumber,
        fullName,
        fullCode,
      ),
    ),
);

// ---------------------------------------------------------------------------------------------
// قانون: جستجو در درخت … / هر جا محصولی انتخاب یا نمایش داده می شود …

When(
  '{actor} درخت محصولات را با {string} جستجو می کند',
  (actor: Actor, term: string) => actor.attemptsTo(SearchTheProductTree(term)),
);

Then(
  'فقط محصول {string} همراه با پوشه های {string} نشان داده شود',
  (productPath: string, folderPath: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureOnlyTheProductAndItsFoldersAreShown(productPath, folderPath),
    ),
);

Then(
  'فقط محصولات {string} و {string} نشان داده شوند',
  (first: string, second: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureOnlyTheseProductsAreShown([first, second]),
    ),
);

When(
  '{actor} در فرم ثبت آنالیز استاندارد محصول را با {string} جستجو می کند',
  (actor: Actor, term: string) =>
    actor.attemptsTo(SearchTheStandardBomProductPicker(term)),
);

Then(
  'محصول {string} با کد {string} برای انتخاب نشان داده شود',
  (fullName: string, fullCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheStandardBomPickerOffers(fullName, fullCode),
    ),
);

When('{actor} لیست آنالیزهای روزانه را مشاهده می کند', (actor: Actor) =>
  actor.attemptsTo(ViewTheDailyBomList()),
);

Then(
  'آنالیز روزانه {string} محصول {string} با کد {string} را نشان دهد',
  (orderNumber: string, fullName: string, fullCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheDailyBomListShowsTheProductOf(orderNumber, fullName, fullCode),
    ),
);

When('{actor} از لیست آنالیزهای روزانه خروجی اکسل می گیرد', (actor: Actor) =>
  actor.attemptsTo(ExportTheDailyBomList()),
);

Then(
  'ردیف آنالیز روزانه {string} در فایل، محصول {string} و کد {string} را داشته باشد',
  (orderNumber: string, fullName: string, fullCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheExportedRowShowsTheProductOf(orderNumber, fullName, fullCode),
    ),
);

// ---------------------------------------------------------------------------------------------
// قانون: محصولات موجود پیش از درخت … — the carry-over (test-only endpoints)

Given(
  'اینکه پیش از درخت محصولات، محصول {string} و سپس محصول {string} ثبت شده باشند',
  (first: string, second: string) =>
    asTheSystemAdmin(RegisterLegacyProducts([first, second])),
);

Given(
  'اینکه پیش از درخت محصولات، آنالیز استاندارد {string} برای محصول {string} ثبت شده باشد',
  (miCode: string, productName: string) =>
    asTheSystemAdmin(RegisterLegacyStandardBom(miCode, productName)),
);

When('درخت محصولات راه اندازی می شود', () =>
  asTheSystemAdmin(SetUpTheProductTree()),
);

Then(
  'محصول {string} با کد {string} در ریشه درخت باشد',
  (name: string, code: string) =>
    asAnObserver(EnsureProductIsAtTheRootWithCode(name, code)),
);

// ---------------------------------------------------------------------------------------------
// قانون: نام کامل محصولی که بر اساس مسیر نام گذاری می شود … / … دستی نام گذاری می شود … (issue #141,
// design `docs/superpowers/specs/2026-11-30-manual-product-naming-design.md`)
//
// Doors as the rest of this feature: the plain `When`s drive `/products` (the product form's «نحوه
// نام‌گذاری» and its «عبارت تکمیلی» / «نام کامل»), every «تلاش …» goes over the API, preconditions
// are made by یاشار and facts read by an observer. A manual product's path («… › UTP › کابل لگراند
// ویژه») is its folder and its own name, not its full name, so «نام کامل محصول «path» «…» باشد» finds
// it by folder and own name (`product-tree.ts#productAt`). Reused: «نام کامل محصول … باشد», «کد کامل
// آن …», «هیچ محصول جدیدی ثبت نشده باشد», «پیغام خطای خالی بودن نام / تکراری بودن نام …», «به او گفته
// شود که نام کامل … قبلا …», «محصول … تغییر نکرده باشد», «نام پوشه … را به … تغییر می دهد», «پوشه … را
// به پوشه … منتقل می کند», «محصول … را به پوشه … منتقل می کند», «آنالیز استاندارد … مربوط به محصول …
// باشد» (above); registring-product's «آنالیز استاندارد … برای محصول … ثبت شده باشد», «آنالیز روزانه
// … بر اساس آنالیز استاندارد …», «محصول … در سیستم ثبت شده باشد», «آنالیز استاندارد … و آنالیز روزانه …
// مربوط به محصول … باشند» and «… نام دستی محصول …» is issue #110's correction there, «به او گفته شود
// که … در N آنالیز استاندارد … استفاده شده است» common.steps.ts's.

When(
  '{actor} محصولی بدون عبارت تکمیلی با کد {string} را در پوشه {string} ثبت می کند',
  (actor: Actor, code: string, folderPath: string) =>
    actor.attemptsTo(RegisterProductInTheTree.using(folderPath, '', code)),
);

When(
  '{actor} تلاش می کند محصولی بدون عبارت تکمیلی با کد {string} را در ریشه درخت ثبت کند',
  (actor: Actor, code: string) =>
    attempts(actor, AttemptToRegisterProductInTheTree('', '', code)),
);

When(
  '{actor} محصولی با نام دستی {string} و کد {string} را در پوشه {string} ثبت می کند',
  (actor: Actor, name: string, code: string, folderPath: string) =>
    actor.attemptsTo(
      RegisterProductInTheTree.using(folderPath, name, code, 'manual'),
    ),
);

Given(
  'اینکه محصولی با نام دستی {string} در پوشه {string} ثبت شده باشد',
  (name: string, folderPath: string) =>
    asTheSystemAdmin(PlaceProductInTheTree.manuallyNamed(folderPath, name)),
);

const theFullNameOfProductAt = (path: string, fullName: string) =>
  asAnObserver(EnsureTheFullNameOfProductAt(path, fullName));

Then('نام کامل محصول {string} {string} باشد', theFullNameOfProductAt);

Then('نام کامل محصول {string} همچنان {string} باشد', theFullNameOfProductAt);

// A folder correction by the System Admin, with a manual product in use below it.
When(
  '{actor} نام پوشه {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, path: string, name: string) =>
    actor.attemptsTo(CorrectFolder.renaming(path, name)),
);

Then(
  'آنالیز استاندارد {string} همچنان مربوط به محصول {string} باشد',
  (miCode: string, fullName: string) =>
    asAnObserver(EnsureStandardBomBelongsToProduct(miCode, fullName)),
);

When(
  '{actor} تلاش می کند محصولی با نام دستی {string} را در پوشه {string} ثبت کند',
  (actor: Actor, name: string, folderPath: string) =>
    attempts(
      actor,
      AttemptToRegisterProductInTheTree(folderPath, name, undefined, 'manual'),
    ),
);

Then('محصول {string} دیگری ثبت نشده باشد', (name: string) =>
  asAnObserver(EnsureNoOtherProductNamedWasRegistered(name)),
);

When(
  '{actor} نام محصول {string} را به نام دستی {string} تغییر می دهد',
  (actor: Actor, path: string, name: string) =>
    actor.attemptsTo(ChangeTheNamingOfProduct.toManual(path, name)),
);

When(
  '{actor} نام محصول {string} را به نام گذاری بر اساس مسیر با عبارت تکمیلی {string} تغییر می دهد',
  (actor: Actor, path: string, closingPhrase: string) =>
    actor.attemptsTo(ChangeTheNamingOfProduct.toPath(path, closingPhrase)),
);

// Noted first, for «محصول … تغییر نکرده باشد».
When(
  '{actor} تلاش می کند نام محصول {string} را به نام دستی {string} تغییر دهد',
  async (actor: Actor, path: string, name: string) => {
    await asTheSystemAdmin(NoteTheTreeProduct(path));
    return attempts(actor, AttemptToChangeTreeProduct.manualName(path, name));
  },
);

When(
  '{actor} نام محصول {string} را به نام دستی {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, path: string, name: string) =>
    actor.attemptsTo(CorrectTheNamingOfProduct.toManual(path, name)),
);

// The manual name itself corrected: issue #110's product name correction, the form already in
// manual naming.
When(
  '{actor} نام دستی محصول {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, path: string, name: string) =>
    actor.attemptsTo(CorrectProduct.using(path, name)),
);

// قانون: محصولاتی که پیش از امکان نام گذاری دستی ثبت شده اند … — sent without `naming`, as a
// client from before it would.
Given(
  'اینکه پیش از امکان نام گذاری دستی، محصول {string} در پوشه {string} ثبت شده باشد',
  productIn,
);

When('امکان نام گذاری دستی راه اندازی می شود', () =>
  asTheSystemAdmin(SetUpManualNaming()),
);

Then('محصول {string} بر اساس مسیر نام گذاری شده باشد', (path: string) =>
  asAnObserver(EnsureProductAtIsPathNamed(path)),
);
