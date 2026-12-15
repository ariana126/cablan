import { Before, BeforeStep, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import {
  performAsAnObserverOtherThanTheActor as asAnObserver,
  performAsTheSystemAdmin as asTheSystemAdmin,
} from '../../screenplay/common/observer';
import {
  attemptOnTheProductTree as attempts,
  GiveTheMiAnotherProduct,
} from '../../screenplay/bom-registration/product-classification';
import { DeclineTheChange } from '../../screenplay/bom-registration/product-classification-form';
import { AllowTheValueToo } from '../../screenplay/bom-registration/product-classification-records';
import {
  DeleteProductNamed,
  DeleteProductWithCode,
  EnsureFolderIsNotRegistered,
  EnsureFolderIsRegistered,
  EnsureNoProductHasAnMi,
  EnsureProductFullCodeIs,
  EnsureProductIsAtTheRootWithCodeLike,
  EnsureProductIsInFolder,
  EnsureProductIsRegisteredWithCode,
  EnsureToldTheCodeIsInvalid,
  EnsureToldTheCodeIsTaken,
  EnsureToldTheFolderIsFull,
  EnsureToldTheFullNameIsTaken,
  EnsureToldTheNameIsEmpty,
  EnsureTreeProductIsUnchangedSinceNoted,
  FillTheFamilyFolderWithFolders,
  FillTheFolderWithProducts,
  forgetTheProductTreeNotes,
  GiveTheFolderItsCode,
  GiveTheFoldersOfThePathTheirCodes,
  LaunchTheClassification,
  PlaceProductAtTheRoot,
  PlaceProductInTheTree,
  RegisterProductFromBeforeTheClassification,
  theNameOfThatProduct,
} from '../../screenplay/bom-registration/product-tree';
import {
  AttemptToChangeTheCodeOfFolder,
  AttemptToChangeTreeProduct,
  ChangeTheCodeOfFolder,
  ChangeTheCodeOfProduct,
  ChangeTheNamingOfProduct,
  RenameProduct,
} from '../../screenplay/bom-registration/product-tree-edits';
import {
  EnsureOnlyTheProductAndItsFoldersAreShown,
  EnsureOnlyTheseProductsAreShown,
  EnsureTheDailyBomListShowsTheProductOf,
  EnsureTheExportedRowShowsTheProductOf,
  EnsureTheMiProductPickerOffers,
  ExportTheDailyBomList,
  SearchTheMiProductPicker,
  SearchTheProductTree,
  ViewTheDailyBomList,
} from '../../screenplay/bom-registration/product-tree-search';
import {
  CorrectTheCodeOfFolder,
  CorrectTheCodeOfProduct,
  CorrectTheNamingOfProduct,
  EnsureMiAndDailyBomBelongToProduct,
  EnsureMiAndDailyBomShowFullCode,
  EnsureMiBelongsToTreeProduct,
} from '../../screenplay/bom-registration/product-tree-correction';
import { RegisterMiUnlessRegistered } from '../../screenplay/bom-registration/manufacturing-instruction';
import { itemsOf } from '../../screenplay/bom-registration/product-path';
import { CorrectProduct } from '../../screenplay/bom-registration/record-correction';
import { EnsureProductIsGone } from '../../screenplay/bom-registration/record-dependencies';

/**
 * product-tree.feature — the tree of folders the system files products in, by family and attribute
 * values (designs `docs/superpowers/specs/2026-11-28-product-tree-design.md` and
 * `2026-12-15-product-classification-design.md`). A folder is named by its path «A › B › C», a product
 * by its full name. Families, allowed values and registering a product are
 * product-classification.steps.ts's.
 *
 * Doors: the plain-voiced `When`s drive `/products` (and, for the display rule, the MI form,
 * `/boms` and its export); every «تلاش …», precondition and fact goes over the API. Preconditions
 * are made by یاشار; facts are read by an observer other than the actor, so the actor's last
 * response survives for «پیغام خطای …» / «به او گفته شود …».
 *
 * Codes: the system gives them, so a precondition naming one registers the product and changes a
 * code only if the system gave another. A code nobody can give («TMP-1») belongs to a product from
 * before the classification, stored through the test stack's legacy door.
 */

Before(() => {
  forgetTheProductTreeNotes();
});

/** Whether the running step states an outcome (keyword «انتظار می رود», or «و» after it). Several
 * sentences here are a precondition after a `Given` and an outcome after a `Then`. */
let theStepStatesAnOutcome = false;
BeforeStep(({ pickleStep }) => {
  theStepStatesAnOutcome = String(pickleStep.type) === 'Outcome';
});

// ---------------------------------------------------------------------------------------------
// Preconditions

Then(
  '(اینکه )محصول {string} در پوشه {string} ثبت شده باشد',
  (name: string, folder: string) =>
    theStepStatesAnOutcome
      ? asAnObserver(EnsureProductIsInFolder(name, folder))
      : asTheSystemAdmin(PlaceProductInTheTree({ name, folder })),
);

Given(
  '(اینکه )محصولی با نام دستی {string} در پوشه {string} ثبت شده باشد',
  (name: string, folder: string) =>
    asTheSystemAdmin(PlaceProductInTheTree({ name, folder, naming: 'manual' })),
);

Given(
  'پوشه های مسیر {string} کدهای {string} را داشته باشند',
  (path: string, codes: string) =>
    asTheSystemAdmin(GiveTheFoldersOfThePathTheirCodes(path, codes)),
);

Then(
  'پوشه {string} با کد {string} در سیستم ثبت شده باشد',
  (path: string, code: string) =>
    theStepStatesAnOutcome
      ? asAnObserver(EnsureFolderIsRegistered(path, code))
      : asTheSystemAdmin(GiveTheFolderItsCode(path, code)),
);

// «پوشه هایی با کدهای "01، 03"»: the folders' and products' names are nobody's concern.
Given(
  'اینکه پوشه هایی با کدهای {string} در پوشه {string} ثبت شده باشند',
  (codes: string, family: string) =>
    asTheSystemAdmin(FillTheFamilyFolderWithFolders(family, itemsOf(codes))),
);

Given(
  'اینکه محصولاتی با کدهای {string} در پوشه {string} ثبت شده باشند',
  (codes: string, path: string) =>
    asTheSystemAdmin(FillTheFolderWithProducts(path, itemsOf(codes))),
);

/** The codes «با کدهای "01" تا "99"» means, checked against the count the step states. */
const codesBetween = (count: number, from: string, to: string): string[] => {
  const codes = Array.from({ length: Number(to) - Number(from) + 1 }, (_, at) =>
    String(Number(from) + at).padStart(2, '0'),
  );
  if (codes.length !== count) {
    throw new Error(`"${from}" to "${to}" are not ${count} codes.`);
  }
  return codes;
};

Given(
  'اینکه {int} پوشه با کدهای {string} تا {string} در پوشه {string} ثبت شده باشند',
  (count: number, from: string, to: string, family: string) =>
    asTheSystemAdmin(
      FillTheFamilyFolderWithFolders(family, codesBetween(count, from, to)),
    ),
);

Given(
  'اینکه {int} محصول با کدهای {string} تا {string} در پوشه {string} ثبت شده باشند',
  (count: number, from: string, to: string, path: string) =>
    asTheSystemAdmin(
      FillTheFolderWithProducts(path, codesBetween(count, from, to)),
    ),
);

Given('محصول {string} حذف شده باشد', (name: string) =>
  asTheSystemAdmin(DeleteProductNamed(name)),
);

Given(
  'محصول دارای کد {string} در پوشه {string} حذف شده باشد',
  (code: string, path: string) =>
    asTheSystemAdmin(DeleteProductWithCode(path, code)),
);

Given(
  'مقدار {string} به مقادیر مجاز {string} در همه شاخه های {string} اضافه شده باشد',
  (value: string, attribute: string, family: string) =>
    asTheSystemAdmin(AllowTheValueToo(family, attribute, value)),
);

Given(
  '(اینکه )محصول {string} با کد {string} در ریشه درخت باشد',
  (name: string, code: string) =>
    asTheSystemAdmin(PlaceProductAtTheRoot(name, code)),
);

Given('اینکه محصول {string} در ریشه درخت باشد', (name: string) =>
  asTheSystemAdmin(PlaceProductAtTheRoot(name)),
);

Given(
  'اینکه محصولات {string} با کد {string} و {string} با کد {string} در ریشه درخت باشند',
  (first: string, firstCode: string, second: string, secondCode: string) =>
    asTheSystemAdmin(
      PlaceProductAtTheRoot(first, firstCode),
      PlaceProductAtTheRoot(second, secondCode),
    ),
);

// Checked, not arranged: no step before it registers one.
Given('برای آن محصول هیچ روش تولیدی ثبت نشده باشد', () =>
  asTheSystemAdmin(EnsureNoProductHasAnMi()),
);

// ---------------------------------------------------------------------------------------------
// The MI («روش تولید») of a product — preconditions

Given(
  '(اینکه )روش تولید {string} برای محصول {string} ثبت شده باشد',
  (miCode: string, productName: string) =>
    asTheSystemAdmin(RegisterMiUnlessRegistered({ miCode, productName })),
);

Given(
  'اینکه روش تولید {string} برای محصول {string} در پوشه {string} ثبت شده باشد',
  (miCode: string, productName: string, folder: string) =>
    asTheSystemAdmin(
      PlaceProductInTheTree({ name: productName, folder }),
      RegisterMiUnlessRegistered({ miCode, productName }),
    ),
);

Given('روش تولید {string} برای آن محصول ثبت شده باشد', (miCode: string) =>
  asTheSystemAdmin(
    RegisterMiUnlessRegistered({
      miCode,
      productName: theNameOfThatProduct(),
    }),
  ),
);

Given(
  'یاشار محصول روش تولید {string} را به {string} تغییر داده و اعمال آن در اطلاعات و سوابق مرتبط را تایید کرده باشد',
  (miCode: string, productName: string) =>
    asTheSystemAdmin(GiveTheMiAnotherProduct(miCode, productName)),
);

// ---------------------------------------------------------------------------------------------
// Changing a product's code and naming, and a folder's code

When(
  '{actor} کد محصول {string} را به {string} تغییر می دهد',
  (actor: Actor, name: string, code: string) =>
    actor.attemptsTo(ChangeTheCodeOfProduct.using(name, code)),
);

When(
  '{actor} نام محصول {string} را به {string} تغییر می دهد',
  (actor: Actor, name: string, newName: string) =>
    actor.attemptsTo(RenameProduct.using(name, newName)),
);

When(
  '{actor} نام محصول {string} را به نام دستی {string} تغییر می دهد',
  (actor: Actor, name: string, manualName: string) =>
    actor.attemptsTo(ChangeTheNamingOfProduct.toManual(name, manualName)),
);

When(
  '{actor} نام محصول {string} را به نام گذاری خودکار تغییر می دهد',
  (actor: Actor, name: string) =>
    actor.attemptsTo(ChangeTheNamingOfProduct.toAutomatic(name)),
);

// With a product in use below the folder it stops at the confirmation, which the next step answers.
When(
  '{actor} کد پوشه {string} را به {string} تغییر می دهد',
  (actor: Actor, path: string, code: string) =>
    actor.attemptsTo(ChangeTheCodeOfFolder.using(path, code)),
);

When(
  '{actorName} تلاش می کند کد محصول {string} را به {string} تغییر دهد',
  (actorName: string, name: string, code: string) =>
    attempts(
      actorName,
      AttemptToChangeTreeProduct.code(name, code),
      [400, 403, 409],
    ),
);

When(
  '{actorName} تلاش می کند نام محصول {string} را به نام دستی {string} تغییر دهد',
  (actorName: string, name: string, manualName: string) =>
    attempts(
      actorName,
      AttemptToChangeTreeProduct.manualName(name, manualName),
    ),
);

When(
  '{actorName} تلاش می کند نام محصول {string} را به نام دستی {string} تغییر دهد و اعمال آن را تایید کند',
  (actorName: string, name: string, manualName: string) =>
    attempts(
      actorName,
      AttemptToChangeTreeProduct.manualNameWithTheCorrectionApplied(
        name,
        manualName,
      ),
    ),
);

When(
  '{actorName} تلاش می کند کد پوشه {string} را به {string} تغییر دهد',
  (actorName: string, path: string, code: string) =>
    attempts(
      actorName,
      AttemptToChangeTheCodeOfFolder(path, code),
      [400, 403, 409],
    ),
);

// ---------------------------------------------------------------------------------------------
// The System Admin's corrections (issue #110's confirmation, in the browser)

When(
  '{actor} کد پوشه {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, path: string, code: string) =>
    actor.attemptsTo(CorrectTheCodeOfFolder.using(path, code)),
);

When(
  '{actor} کد محصول {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, name: string, code: string) =>
    actor.attemptsTo(CorrectTheCodeOfProduct.using(name, code)),
);

When(
  '{actor} نام محصول {string} را به نام دستی {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, name: string, manualName: string) =>
    actor.attemptsTo(CorrectTheNamingOfProduct.toManual(name, manualName)),
);

// The manual name itself corrected: issue #110's product name correction, the form already in
// manual naming.
When(
  '{actor} نام دستی محصول {string} را به {string} تغییر می دهد و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند',
  (actor: Actor, name: string, newName: string) =>
    actor.attemptsTo(CorrectProduct.using(name, newName)),
);

// Also product-classification.feature's, whose changes have a confirmation of their own.
When('اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند', () =>
  actorInTheSpotlight().attemptsTo(DeclineTheChange()),
);

// ---------------------------------------------------------------------------------------------
// Facts

Then(
  'پوشه {string} با کد {string} همچنان در سیستم ثبت شده باشد',
  (path: string, code: string) =>
    asAnObserver(EnsureFolderIsRegistered(path, code)),
);

Then('پوشه {string} دیگر در درخت نباشد', (path: string) =>
  asAnObserver(EnsureFolderIsNotRegistered(path)),
);

Then(
  'محصول {string} در پوشه {string} در سیستم ثبت شده باشد',
  (name: string, path: string) =>
    asAnObserver(EnsureProductIsInFolder(name, path)),
);

Then(
  'محصول {string} با کد {string} (همچنان )در سیستم ثبت شده باشد',
  (name: string, code: string) =>
    asAnObserver(EnsureProductIsRegisteredWithCode(name, code)),
);

Then(
  'کد کامل محصول {string} (همچنان ){string} باشد',
  (name: string, fullCode: string) =>
    asAnObserver(EnsureProductFullCodeIs(name, fullCode)),
);

Then(
  'محصول {string} با کدی که با {string} شروع می شود در ریشه درخت باشد',
  (name: string, prefix: string) =>
    asAnObserver(EnsureProductIsAtTheRootWithCodeLike(name, prefix)),
);

Then('محصول {string} در سیستم نباشد', (name: string) =>
  asAnObserver(EnsureProductIsGone(name)),
);

Then('محصول {string} تغییر نکرده باشد', (name: string) =>
  asAnObserver(EnsureTreeProductIsUnchangedSinceNoted(name)),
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

// ---------------------------------------------------------------------------------------------
// What the actor was told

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
// قانون: جستجو در درخت … / هر جا محصولی انتخاب یا نمایش داده می شود …

When(
  '{actor} درخت محصولات را با {string} جستجو می کند',
  (actor: Actor, term: string) => actor.attemptsTo(SearchTheProductTree(term)),
);

Then(
  'فقط محصول {string} همراه با پوشه های {string} نشان داده شود',
  (fullName: string, folderPath: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureOnlyTheProductAndItsFoldersAreShown(fullName, folderPath),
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
// قانون: محصولات موجود پیش از طبقه بندی … در ریشه درخت قرار می گیرند و همه سوابقشان حفظ می شود

Given(
  'اینکه پیش از طبقه بندی بر اساس ویژگی ها، محصول {string} در پوشه {string} ثبت شده باشد',
  (name: string, path: string) =>
    asTheSystemAdmin(RegisterProductFromBeforeTheClassification(name, path)),
);

When('طبقه بندی بر اساس ویژگی ها راه اندازی می شود', () =>
  asTheSystemAdmin(LaunchTheClassification()),
);
