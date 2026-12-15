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
  EnsureToldTheCodeIsInvalid,
  EnsureToldTheFolderIsFull,
  EnsureToldTheNameIsEmpty,
  EnsureTheAttemptWasRefusedWith,
  EnsureProductIsRegisteredWithCode,
  EnsureEachCodeIsOneOf,
  EnsureNoTwoOfThemShareACode,
  SetUpTheAutomaticCoding,
  DeleteFolderAt,
  DeleteProductAt,
  DeleteProductWithCode,
  FillTheFolder,
  forgetTheProductTreeNotes,
  NoteTheProductTree,
  NoteTheTreeProduct,
  PlaceProductInTheTree,
  RegisterFolderAt,
  RegisterFolderPath,
  RegisterFolderIn,
  RegisterProductsAtTheRoot,
  EnsureProductHasNoMiInTheTree,
} from '../../screenplay/bom-registration/product-tree';
import {
  AttemptToDeleteFolder,
  AttemptToMoveFolder,
  AttemptToRegisterFolder,
  AttemptToEditFolder,
  CancelTheFolderDeletion,
  ChangeTheCodeOfFolder,
  ChooseToDeleteFolder,
  ConfirmTheFolderDeletion,
  EditFolder,
  EnsureFolderIsStillIn,
  EnsureFolderAndItsSubfoldersAreGone,
  EnsureNoFolderOfThePathWasDeleted,
  EnsureToldAFolderCannotMoveIntoItself,
  EnsureToldHowManyFoldersWillBeDeleted,
  EnsureToldTheFolderHoldsAProduct,
  forgetTheNotedFolders,
  MoveFolder,
  NoteTheFolder,
  RegisterFolder,
  EnsureToldTheFolderHoldsAProductInUse,
} from '../../screenplay/bom-registration/product-folders';
import {
  AttemptToChangeTreeProduct,
  AttemptToRegisterProductInTheTree,
  ChangeTheCodeOfProduct,
  MoveProduct,
  RenameProduct,
  RegisterProductInTheTree,
} from '../../screenplay/bom-registration/product-tree-products';
import {
  EnsureOnlyTheseProductsAreShown,
  EnsureOnlyTheProductAndItsFoldersAreShown,
  EnsureTheDailyBomListShowsTheProductOf,
  EnsureTheExportedRowShowsTheProductOf,
  EnsureTheMiProductPickerOffers,
  ExportTheDailyBomList,
  SearchTheProductTree,
  SearchTheMiProductPicker,
  ViewTheDailyBomList,
} from '../../screenplay/bom-registration/product-tree-search';
import {
  CorrectFolder,
  CorrectTheCodeOfProduct,
  EnsureMiAndDailyBomBelongToProduct,
  EnsureMiAndDailyBomShowFullCode,
  EnsureMiBelongsToTreeProduct,
  MoveProductInUse,
} from '../../screenplay/bom-registration/product-tree-correction';
import {
  pathOf,
  segmentsOf,
} from '../../screenplay/bom-registration/product-path';
import { RegisterMiUnlessRegistered } from '../../screenplay/bom-registration/manufacturing-instruction';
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
 * ثبت نشده باشد» / «… تغییر نکرده باشد» compare with how it stood. The attempt's own step checks it
 * was refused; the browser's `When`s check that their dialog closed.
 *
 * Codes (issue #148, design `docs/superpowers/specs/2026-12-15-automatic-tree-codes-design.md`): the
 * system gives them, so no registration states one. A precondition naming a two-digit code registers
 * the node and changes the code only if it was given another; a code from before the automatic ones
 * («7», «002», «tmp-1») is stored through the test stack's legacy doors.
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
const attempts = async (
  actor: Actor,
  attempt: Activity,
  // 403 for the role, 409 for a rule of the tree. A 400 is expected only where the attempt is an
  // invalid value; anywhere else it would mean the request itself was wrong.
  refusals: number[] = [403, 409],
) => {
  await asTheSystemAdmin(NoteTheProductTree());
  triedThrough('api');
  actorCalled(actor.name);
  return actor.attemptsTo(attempt, EnsureTheAttemptWasRefusedWith(refusals));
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
  '(اینکه )پوشه {string} با کد {string} در پوشه {string} ثبت شده باشد',
  folderWithCodeIn,
);

const folderWithCodeAtTheRoot = (name: string, code: string) =>
  asTheSystemAdmin(RegisterFolderAt(name, code));

Given(
  '(اینکه )پوشه {string} با کد {string} در ریشه درخت ثبت شده باشد',
  folderWithCodeAtTheRoot,
);

Given(
  'اینکه پوشه {string} در پوشه {string} ثبت شده باشد',
  (name: string, parentPath: string) =>
    asTheSystemAdmin(
      RegisterFolderPath(pathOf([...segmentsOf(parentPath), name])),
    ),
);

Given(
  'اینکه پوشه های {string} و {string} با کدهای {string} و {string} در پوشه {string} ثبت شده باشند',
  (
    first: string,
    second: string,
    firstCode: string,
    secondCode: string,
    parentPath: string,
  ) =>
    asTheSystemAdmin(
      RegisterFolderIn(parentPath, first, firstCode),
      RegisterFolderIn(parentPath, second, secondCode),
    ),
);

// «پوشه هایی با کدهای "01، 03"»: the folders' names are nobody's concern.
Given(
  'اینکه پوشه هایی با کدهای {string} در پوشه {string} ثبت شده باشند',
  (codes: string, parentPath: string) =>
    asTheSystemAdmin(
      ...codes
        .split('،')
        .map((code) => code.trim())
        .map((code) => RegisterFolderIn(parentPath, `پوشه تست ${code}`, code)),
    ),
);

Given(
  '(اینکه ){int} پوشه با کدهای {string} تا {string} و {int} محصول با کدهای {string} تا {string} در پوشه {string} ثبت شده باشند',
  (
    folderCount: number,
    firstFolderCode: string,
    lastFolderCode: string,
    productCount: number,
    firstProductCode: string,
    lastProductCode: string,
    path: string,
  ) =>
    asTheSystemAdmin(
      FillTheFolder(
        path,
        { count: folderCount, from: firstFolderCode, to: lastFolderCode },
        { count: productCount, from: firstProductCode, to: lastProductCode },
      ),
    ),
);

Given(
  '{int} پوشه با کدهای {string} تا {string} در پوشه {string} ثبت شده باشند',
  (count: number, from: string, to: string, path: string) =>
    asTheSystemAdmin(FillTheFolder(path, { count, from, to })),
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

const productWithCodeAtTheRoot = (name: string, code: string) =>
  productWithCodeIn(name, code, '');

Given(
  'محصول {string} با کد {string} در ریشه درخت ثبت شده باشد',
  productWithCodeAtTheRoot,
);

Given(
  'اینکه محصول {string} با کد {string} در ریشه درخت باشد',
  productWithCodeAtTheRoot,
);

Given(
  'محصولات {string} و {string} با کدهای {string} و {string} در پوشه {string} ثبت شده باشند',
  (
    first: string,
    second: string,
    firstCode: string,
    secondCode: string,
    folderPath: string,
  ) =>
    asTheSystemAdmin(
      PlaceProductInTheTree.in(folderPath, first, firstCode),
      PlaceProductInTheTree.in(folderPath, second, secondCode),
    ),
);

Given(
  'پوشه {string} با کد {string} و محصول {string} با کد {string} در پوشه {string} ثبت شده باشند',
  (
    folderName: string,
    folderCode: string,
    productName: string,
    productCode: string,
    parentPath: string,
  ) =>
    asTheSystemAdmin(
      RegisterFolderIn(parentPath, folderName, folderCode),
      PlaceProductInTheTree.in(parentPath, productName, productCode),
    ),
);

Given(
  'پوشه {string} و محصول {string} حذف شده باشند',
  (folderPath: string, productPath: string) =>
    asTheSystemAdmin(DeleteFolderAt(folderPath), DeleteProductAt(productPath)),
);

Given('یاشار پوشه {string} را حذف کرده باشد', (path: string) =>
  asTheSystemAdmin(DeleteFolderAt(path)),
);

Given(
  'محصول دارای کد {string} در پوشه {string} حذف شده باشد',
  (code: string, folderPath: string) =>
    asTheSystemAdmin(DeleteProductWithCode(folderPath, code)),
);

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

/** A product at `path` (with `code` its own, or `fullCode` its path's), then MI `miCode` for it. */
const miForTreeProduct = async (
  miCode: string,
  placement: Activity,
  path: string,
) => {
  await asTheSystemAdmin(placement);
  return asTheSystemAdmin(
    RegisterMiUnlessRegistered({ miCode, productName: path }),
  );
};

const miForProductWithCode = (miCode: string, path: string, code: string) =>
  miForTreeProduct(miCode, PlaceProductInTheTree.atPath(path, code), path);

const miForProduct = (miCode: string, path: string) =>
  miForTreeProduct(miCode, PlaceProductInTheTree.atPath(path), path);

Given(
  '(اینکه )روش تولید {string} برای محصول {string} ثبت شده باشد',
  miForProduct,
);

Given(
  'روش تولید {string} برای محصول {string} با کد {string} (در ریشه درخت )ثبت شده باشد',
  miForProductWithCode,
);

// قانون: پوشه ها و محصولاتی که پیش از کدگذاری خودکار ثبت شده اند … — their codes («002», «7») are ones
// nobody can give any more, so the registrations these share go through the legacy doors.
Given(
  'اینکه پیش از کدگذاری خودکار، پوشه {string} با کد {string} در ریشه درخت ثبت شده باشد',
  folderWithCodeAtTheRoot,
);

Given(
  'اینکه پیش از کدگذاری خودکار، روش تولید {string} برای محصول {string} با کد {string} در ریشه درخت ثبت شده باشد',
  miForProductWithCode,
);

Given(
  'اینکه روش تولید {string} برای محصول {string} با کد کامل {string} ثبت شده باشد',
  (miCode: string, path: string, fullCode: string) =>
    miForTreeProduct(
      miCode,
      PlaceProductInTheTree.atPathWithFullCode(path, fullCode),
      path,
    ),
);

// Checked, not arranged: no step before it registers one.
Given('برای آن محصول هیچ روش تولیدی ثبت نشده باشد', () =>
  asTheSystemAdmin(EnsureProductHasNoMiInTheTree()),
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
  '{actor} محصول {string} را در ریشه درخت ثبت می کند',
  (actor: Actor, name: string) =>
    actor.attemptsTo(RegisterProductInTheTree.using('', name)),
);

When(
  '{actor} پوشه {string} و سپس محصول {string} را در پوشه {string} ثبت می کند',
  (actor: Actor, folderName: string, productName: string, parentPath: string) =>
    actor.attemptsTo(
      RegisterFolder.using(parentPath, folderName),
      RegisterProductInTheTree.using(parentPath, productName),
    ),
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
  '{actor} تلاش می کند پوشه با نام {string} را در ریشه درخت ثبت کند',
  (actor: Actor, name: string) =>
    attempts(actor, AttemptToRegisterFolder.in('', name), [400]),
);

When(
  '{actor} تلاش می کند پوشه {string} را در پوشه {string} ثبت کند',
  (actor: Actor, name: string, parentPath: string) =>
    attempts(actor, AttemptToRegisterFolder.in(parentPath, name)),
);

When(
  '{actor} تلاش می کند پوشه {string} را در ریشه درخت ثبت کند',
  (actor: Actor, name: string) =>
    attempts(actor, AttemptToRegisterFolder.in('', name)),
);

When(
  '{actor} تلاش می کند محصول {string} را در پوشه {string} ثبت کند',
  (actor: Actor, name: string, folderPath: string) =>
    attempts(actor, AttemptToRegisterProductInTheTree(folderPath, name)),
);

When(
  '{actor} تلاش می کند محصول با نام {string} را در ریشه درخت ثبت کند',
  (actor: Actor, name: string) =>
    attempts(actor, AttemptToRegisterProductInTheTree('', name), [400]),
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

Then('پیغام خطای نامعتبر بودن کد نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheCodeIsInvalid()),
);

Then('پیغام خطای تکمیل ظرفیت پوشه نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheFolderIsFull()),
);

Then('پیغام خطای خالی بودن نام نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheNameIsEmpty()),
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

When(
  '{actor} نام محصول {string} را به {string} تغییر می دهد',
  (actor: Actor, path: string, name: string) =>
    actor.attemptsTo(RenameProduct.using(path, name)),
);

Then(
  'محصول {string} با کد {string} (همچنان )در سیستم ثبت شده باشد',
  (path: string, code: string) =>
    asAnObserver(EnsureProductIsRegisteredWithCode(path, code)),
);

Then(
  'کد کامل محصول {string} همچنان با کد {string} تمام شود',
  (path: string, code: string) =>
    asAnObserver(EnsureProductIsRegisteredWithCode(path, code)),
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
    return attempts(
      actor,
      AttemptToChangeTreeProduct.code(path, code),
      [400, 403, 409],
    );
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
  '{actor} کد پوشه {string} را به {string} تغییر می دهد',
  (actor: Actor, path: string, code: string) =>
    actor.attemptsTo(ChangeTheCodeOfFolder.using(path, code)),
);

// «و کد پوشه …» after another action of the same actor.
When(
  'کد پوشه {string} را به {string} تغییر می دهد',
  (path: string, code: string) =>
    actorInTheSpotlight().attemptsTo(ChangeTheCodeOfFolder.using(path, code)),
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
    return attempts(
      actor,
      AttemptToEditFolder(path, { code }),
      [400, 403, 409],
    );
  },
);

When(
  '{actor} تلاش می کند پوشه {string} را به پوشه {string} منتقل کند',
  async (actor: Actor, path: string, destinationPath: string) => {
    await asTheSystemAdmin(NoteTheFolder(path));
    return attempts(actor, AttemptToMoveFolder(path, destinationPath));
  },
);

Then(
  'پوشه {string} همچنان در پوشه {string} باشد',
  (path: string, parentPath: string) =>
    asAnObserver(EnsureFolderIsStillIn(path, parentPath)),
);

Then('پوشه {string} همچنان در ریشه درخت باشد', (path: string) =>
  asAnObserver(EnsureFolderIsStillIn(path, '')),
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

When(
  '{actor} کد محصول {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, path: string, code: string) =>
    actor.attemptsTo(CorrectTheCodeOfProduct.using(path, code)),
);

When('اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند', () =>
  actorInTheSpotlight().attemptsTo(DeclineTheCorrection()),
);

Then(
  'کد کامل محصول {string} (همچنان ){string} باشد',
  (path: string, fullCode: string) =>
    asAnObserver(EnsureProductFullCodeIs(path, fullCode)),
);

When(
  '{actor} محصول {string} را به پوشه {string} منتقل می کند و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, path: string, destinationPath: string) =>
    actor.attemptsTo(MoveProductInUse.using(path, destinationPath)),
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
  '{actor} در فرم ثبت روش تولید محصول را با {string} جستجو می کند',
  (actor: Actor, term: string) =>
    actor.attemptsTo(SearchTheMiProductPicker(term)),
);

Then(
  'محصول {string} با کد {string} برای انتخاب نشان داده شود',
  (fullName: string, fullCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheMiProductPickerOffers(fullName, fullCode),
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
// قانون: پوشه ها و محصولاتی که پیش از کدگذاری خودکار ثبت شده اند کد "tmp" … می گیرند (issue #148)

When('کدگذاری خودکار راه اندازی می شود', () =>
  asTheSystemAdmin(SetUpTheAutomaticCoding()),
);

Then(
  'کدهای پوشه {string} و محصولات {string} و {string} هر کدام یکی از {string}، {string} و {string} باشد',
  (
    folder: string,
    firstProduct: string,
    secondProduct: string,
    firstCode: string,
    secondCode: string,
    thirdCode: string,
  ) =>
    asAnObserver(
      EnsureEachCodeIsOneOf(
        { folders: [folder], products: [firstProduct, secondProduct] },
        [firstCode, secondCode, thirdCode],
      ),
    ),
);

Then('هیچ دو تایی از آن ها کد یکسان نداشته باشند', () =>
  asAnObserver(EnsureNoTwoOfThemShareACode()),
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
  '{actor} محصولی بدون عبارت تکمیلی را در پوشه {string} ثبت می کند',
  (actor: Actor, folderPath: string) =>
    actor.attemptsTo(RegisterProductInTheTree.using(folderPath, '')),
);

When(
  '{actor} تلاش می کند محصولی بدون عبارت تکمیلی را در ریشه درخت ثبت کند',
  (actor: Actor) =>
    attempts(actor, AttemptToRegisterProductInTheTree('', ''), [400]),
);

When(
  '{actor} محصولی با نام دستی {string} را در پوشه {string} ثبت می کند',
  (actor: Actor, name: string, folderPath: string) =>
    actor.attemptsTo(
      RegisterProductInTheTree.using(folderPath, name, 'manual'),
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

When(
  '{actor} تلاش می کند محصولی با نام دستی {string} را در پوشه {string} ثبت کند',
  (actor: Actor, name: string, folderPath: string) =>
    attempts(
      actor,
      AttemptToRegisterProductInTheTree(folderPath, name, 'manual'),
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

// ---------------------------------------------------------------------------------------------
// The MI («روش تولید») of a tree product — preconditions above; the in-use refusals and what the
// corrections carry into it (plan `2026-12-07-manufacturing-information.md`, Q2)

Then(
  'به او گفته شود که محصول {string} زیر این پوشه در {int} روش تولید {string} استفاده شده است',
  (productFullName: string, count: number, miCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheFolderHoldsAProductInUse(productFullName, count, miCode),
    ),
);

Then(
  'روش تولید {string} و آنالیز روزانه {string} کد کامل محصول را {string} نشان دهند',
  (miCode: string, orderNumber: string, fullCode: string) =>
    asAnObserver(
      EnsureMiAndDailyBomShowFullCode(miCode, orderNumber, fullCode),
    ),
);

Then(
  'روش تولید {string} (همچنان )مربوط به محصول {string} باشد',
  (miCode: string, fullName: string) =>
    asAnObserver(EnsureMiBelongsToTreeProduct(miCode, fullName)),
);

Then(
  'روش تولید {string} و آنالیز روزانه {string} مربوط به محصول {string} باشند',
  (miCode: string, orderNumber: string, fullName: string) =>
    asAnObserver(
      EnsureMiAndDailyBomBelongToProduct(miCode, orderNumber, fullName),
    ),
);

Then(
  'روش تولید {string} و آنالیز روزانه {string} مربوط به محصول {string} با کد {string} باشند',
  (miCode: string, orderNumber: string, fullName: string, fullCode: string) =>
    asAnObserver(
      EnsureMiAndDailyBomBelongToProduct(
        miCode,
        orderNumber,
        fullName,
        fullCode,
      ),
    ),
);
