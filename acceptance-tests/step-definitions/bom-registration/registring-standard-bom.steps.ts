import { DataTable, Given, When, Then } from '@cucumber/cucumber';
import {
  Actor,
  actorCalled,
  actorInTheSpotlight,
  Task,
} from '@serenity-js/core';
import {
  NewStandardBomDetails,
  rememberAttempt,
  theAttempt,
  theLastRegisteredStandardBom,
} from '../../screenplay/bom-registration/standard-bom-details';
import { freshOrderNumber } from '../../screenplay/bom-registration/bom-details';
import {
  AttemptToRegisterStandardBomForMiViaApi,
  AttemptToRegisterWithoutSpecifyingActive,
  EnsureNewStandardBomWasNotRegistered,
  EnterNewStandardBomDetails,
  RegisterStandardBom,
  RegisterStandardBomForMi,
  noteTheStandardBomCount,
} from '../../screenplay/bom-registration/register-standard-bom';
import {
  AttemptToMoveTheStandardBomToAnotherMi,
  EnsureToldTheStandardBomKeepsItsMi,
  currentFrom,
  DeleteTheStandardBomOfMi,
  EnsureTheFormAsksForTheWeightsOf,
  EnsureTheListShowsTheRowsOfMi,
  EnsureTheStandardBomAimedAtIsStillRegistered,
  EnsureTheStandardBomOfMiHolds,
  EnsureTheStandardBomShowsItsMi,
  EnsureTheStandardBomsOfMiAre,
  EnsureTheStandardWeightErrorIsShownFor,
  EnsureToldTheLineIsNotInTheMi,
  AttemptToRegisterStandardBomWithALineOutsideTheMi,
  lineNamedByTheHeader,
  MiLine,
  noteTheStandardBomOfMi,
  OpenTheNewStandardBomFormForMi,
  RegisterStandardBomWithOnlyTheWeightsOf,
  StatedStandardBom,
  ViewTheStandardBomList,
} from '../../screenplay/bom-registration/standard-boms-under-mi';
import { WhichStandardBom } from '../../screenplay/bom-registration/standard-boms-of-mi';
import {
  EnsureMiStandardBomCount,
  RegisterMiUnlessRegistered,
} from '../../screenplay/bom-registration/manufacturing-instruction';
import { EnsureTheCompositionOfTheStandardBomFormIsLocked } from '../../screenplay/bom-registration/standard-bom-offer';
import { EnsureDailyBomHasMiCode } from '../../screenplay/bom-registration/daily-bom-pinning';
import { LetTimePass } from '../../screenplay/common/clock';
import { renewTheSessionInTheSpotlight } from '../../screenplay/common/personas';
import { asTheSystemAdminOn } from '../../screenplay/maintenance-management/maintenance-records';
import { EnsureActiveNotSpecifiedErrorShown } from '../../screenplay/bom-registration/standard-bom-form';
import {
  EditStandardBom,
  EnsureStandardBomWasNotEdited,
} from '../../screenplay/bom-registration/edit-standard-bom';
import {
  DeleteStandardBom,
  EnsureStandardBomWasDeleted,
  EnsureStandardBomWasNotDeleted,
} from '../../screenplay/bom-registration/delete-standard-bom';
import { setCurrentEditTarget } from '../../screenplay/common/edit-target';
import {
  ChangeAStandardWeightOf,
  EnsureStandardBomIsRegistered,
  EnsureStandardBomIsUnchanged,
  NoteTheStandardBom,
  RegisterDailyBomOnStandardBom,
} from '../../screenplay/bom-registration/record-dependencies';
import {
  performAsAnObserverOtherThanTheActor,
  performAsTheSystemAdmin,
} from '../../screenplay/common/observer';
import { triedThrough } from '../../screenplay/common/refusal-door-context';
import { EnsureToldTheRecordIsUsedIn } from '../../screenplay/common/record-dependents';
import { EnsureNoDailyBomIsOnStandardBom } from '../../screenplay/bom-registration/daily-bom-order';
import {
  AttemptToChangeTheMaterialsOfStandardBom,
  CORRECTABLE_STANDARD_BOM_ITEMS,
  CorrectStandardBom,
  CorrectTheStandardBomItem,
  correctableItemFor,
  correctStandardBomAsAPrecondition,
  EnsureDailyBomShowsStandardLength,
  EnsureStandardBomWasCorrected,
  RegisterStandardBomWithStandardWeight,
} from '../../screenplay/bom-registration/standard-bom-correction';
import {
  EnsureNoEditEventRecordedForTheNotedDailyBoms,
  EnsureTheStandardWeightCorrectionWasLogged,
  EnsureTheEarlierAuditEntriesAreUnchanged,
  EnsureTheReviewsOfTheNotedDailyBomsAreUnchanged,
  EnsureTheWeightsAndEditDetailsOfTheNotedDailyBomsAreUnchanged,
  NoteTheAuditLogBeforeTheCorrection,
  reviewedDailyBomsWereRegisteredOn,
} from '../../screenplay/bom-registration/standard-bom-correction-effects';
import {
  EnsureTheMiFieldErrorIsShown,
  EnsureTheMiFormShowsAnError,
} from '../../screenplay/bom-registration/manufacturing-instruction';
import {
  EnsureThePreviousStandardBomIsAsNoted,
  EnsureTheNewStandardBomFormShowsStandardBom,
  OpenTheSimilarStandardBomFormOf,
  RegisterSimilarStandardBom,
} from '../../screenplay/bom-registration/similar-standard-bom';

// سناریو: ثبت آنالیز استاندارد جدید
//
// The When ("{actor} آنالیز استاندارد جدید برای محصول {string} ثبت می کند") is defined in
// step-definitions/common.steps.ts, since it was already stubbed there (shared, at least in
// principle, with the sibling bom-reporting features that reference the same precondition text).

// سناریو: ویرایش آنالیز استاندارد
//
// Its own Given ("اینکه یک آنالیز استاندارد برای محصول {string} ثبت شده باشد" — no "در سیستم") is
// defined in step-definitions/common.steps.ts, shared byte-for-byte with this rule's own
// access-denied edit/delete outlines below.

When('{actor} آنالیز استاندارد را ویرایش میکند', (actor: Actor) => {
  setCurrentEditTarget('standard-bom');
  const target = theLastRegisteredStandardBom();
  // A standard BOM's own fields are its description, active flag and weights since the MI.
  const changes: Partial<NewStandardBomDetails> = {
    description: `توضیحات ویرایش شده ${freshOrderNumber()}`,
  };
  rememberAttempt<Partial<NewStandardBomDetails>>(changes);
  return actor.attemptsTo(EditStandardBom.using(target.miCode, changes));
});

// "اطلاعات ویرایش شده در سیستم ثبت شده باشد" is defined in
// step-definitions/bom-registration/common.steps.ts (shared, at least in principle, with
// registring-bom.feature's own "آنالیز روزانه" edit scenario, which carries the exact same generic
// wording but has no automation yet).

// سناریو: حذف آنالیز استاندارد

When('{actor} آنالیز استاندارد را حذف میکند', (actor: Actor) =>
  actor.attemptsTo(
    DeleteStandardBom.using(theLastRegisteredStandardBom().miCode),
  ),
);

Then('آنالیز استاندارد از سیستم حذف شده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureStandardBomWasDeleted()),
);

// قانون: فقط مدیر بازرسی و مدیر سیستم مجاز به ثبت، ویرایش یا حذف آنالیز استاندارد هستند
// (پیغام خطای عدم دسترسی نشان داده شود — تعریف شده در step-definitions/common.steps.ts)

Then('آنالیز استاندارد جدیدی ثبت نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureNewStandardBomWasNotRegistered()),
);

When('{actor} تلاش می کند آنالیز استاندارد را ویرایش کند', (actor: Actor) =>
  actor.attemptsTo(
    EditStandardBom.viaApiUsing(theLastRegisteredStandardBom().id, {
      description: 'تلاش-بدون-دسترسی',
    }),
  ),
);

Then('آنالیز استاندارد ویرایش نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureStandardBomWasNotEdited()),
);

When('{actor} تلاش می کند آنالیز استاندارد را حذف کند', (actor: Actor) =>
  actor.attemptsTo(
    DeleteStandardBom.viaApiUsing(theLastRegisteredStandardBom().id),
  ),
);

Then('آنالیز استاندارد از سیستم حذف نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureStandardBomWasNotDeleted()),
);

// قانون: وضعیت فعال بودن آنالیز استاندارد باید هنگام ثبت توسط کاربر مشخص شود

When('وضعیت فعال بودن را مشخص نمی کند', () => {
  const changes: NewStandardBomDetails = {
    ...theAttempt<NewStandardBomDetails>(),
    active: undefined,
  };
  rememberAttempt<NewStandardBomDetails>(changes);
  return actorInTheSpotlight().attemptsTo(
    AttemptToRegisterWithoutSpecifyingActive(),
  );
});

Then('پیغام خطای عدم تعیین وضعیت فعال بودن نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureActiveNotSpecifiedErrorShown()),
);

// Said of the MI form now (registring-mi: a duplicate code registered, edited in or kept by a similar
// MI) — the form's alert or field error.
Then('پیغام خطای کد MI تکراری نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheMiFormShowsAnError(
      '#actor ensures the duplicate MI code error is shown',
    ),
  ),
);

// «پیغام خطای کد MI نشان داده شود» is said in registring-bom too (issue #101), so it lives in
// step-definitions/bom-registration/common.steps.ts, dispatched on `common/mi-code-error-context.ts`.

// Said of the MI form now (registring-mi's empty-field outline).
Then('پیغام خطای متراژ استاندارد نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheMiFieldErrorIsShown('متراژ استاندارد'),
  ),
);

// قانون: آنالیز استانداردی که بر اساس آن آنالیز روزانه ثبت شده باشد قابل حذف یا ویرایش نیست
// (issue #94)
//
// The deletion and the three edit attempts drive `/standard-boms` (a refusal leaves the dialog
// open, its alert saying where the standard BOM is used); the precondition and the facts go
// through the API as the system admin. Each edit notes the standard BOM first, so «… ویرایش نشده
// باشد» can say it is exactly as it was.

const aDailyBomIsRegisteredOn = (orderNumber: string, miCode: string) =>
  performAsTheSystemAdmin(RegisterDailyBomOnStandardBom(orderNumber, miCode));

Given(
  'اینکه آنالیز روزانه {string} با کد MI {string} ثبت شده باشد',
  aDailyBomIsRegisteredOn,
);

// The same precondition as an «و» continuation (issue #126's System Admin rule states it after an
// order or a standard BOM).
Given(
  'آنالیز روزانه {string} با کد MI {string} ثبت شده باشد',
  aDailyBomIsRegisteredOn,
);

When(
  '{actor} تلاش می کند آنالیز استاندارد {string} را حذف کند',
  (actor: Actor, miCode: string) => {
    triedThrough('browser');
    return actor.attemptsTo(DeleteStandardBom.using(miCode));
  },
);

Then('آنالیز استاندارد {string} از سیستم حذف نشده باشد', (miCode: string) =>
  performAsTheSystemAdmin(EnsureStandardBomIsRegistered(miCode)),
);

/** An edit attempt: the standard BOM noted first, then changed through the form. */
const triesToEditTheStandardBom = async (
  actor: Actor,
  miCode: string,
  edit: Task,
) => {
  await performAsTheSystemAdmin(NoteTheStandardBom(miCode));
  triedThrough('browser');
  return actor.attemptsTo(edit);
};

When(
  '{actor} تلاش می کند وزن های استاندارد آنالیز استاندارد {string} را تغییر دهد',
  (actor: Actor, miCode: string) =>
    triesToEditTheStandardBom(actor, miCode, ChangeAStandardWeightOf(miCode)),
);

// Read by an observer other than the actor: issue #126 has یاشار himself attempt over the API,
// and the «به او گفته شود …» that follows judges his last response.
Then('آنالیز استاندارد {string} ویرایش نشده باشد', (miCode: string) =>
  performAsAnObserverOtherThanTheActor(EnsureStandardBomIsUnchanged(miCode)),
);

// Also said by registring-order (issue #101) of an order's daily BOMs, after its «تلاش …» edits and
// deletes — made over the API, so read from the 409 (`refusal-door-context.ts`).
Then(
  'به او گفته شود که {string} در {int} آنالیز روزانه {string} استفاده شده است',
  (_subject: string, count: number, orderNumber: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheRecordIsUsedIn({
        kind: 'daily-bom',
        count,
        name: orderNumber,
      }),
    ),
);

// قانون: مدیر کارخانه اطلاعات در حال استفاده را مانند مدیر بازرسی نمی تواند اصلاح کند (issue #130)
//
// The factory manager gets no System Admin exception: the issue #94 attempt above («… تلاش می کند
// متراژ استاندارد آنالیز استاندارد … را تغییر دهد», through `/standard-boms`) is refused as Management's is.
// The precondition names no order, so the daily BOM gets a fresh one; the refusal is read where the
// attempt was made, naming the kind and the count only.

Given(
  'اینکه آنالیز روزانه ای بر اساس آنالیز استاندارد {string} ثبت شده باشد',
  (miCode: string) => aDailyBomIsRegisteredOn(freshOrderNumber(), miCode),
);

Then(
  'به او گفته شود که {string} در {int} آنالیز روزانه استفاده شده است',
  (_subject: string, count: number) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheRecordIsUsedIn({ kind: 'daily-bom', count }),
    ),
);

// قانون: آنالیز استانداردی که کد MI آن به سفارشی تخصیص داده شده قابل حذف یا ویرایش نیست (issue #101)
//
// The attempts are the issue #94 rule's own (above), through `/standard-boms`; the order Given is
// step-definitions/common.steps.ts's, which registers MI-100's standard BOM unless it is. No daily
// BOM is ever registered here, so the only thing holding the standard BOM is the order.

Given(
  'هیچ آنالیز روزانه ای با کد MI {string} ثبت نشده باشد',
  (miCode: string) =>
    performAsTheSystemAdmin(EnsureNoDailyBomIsOnStandardBom(miCode)),
);

Then(
  'به او گفته شود که {string} در {int} سفارش {string} استفاده شده است',
  (_subject: string, count: number, orderNumber: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheRecordIsUsedIn({ kind: 'order', count, name: orderNumber }),
    ),
);

// قانون: مدیر سیستم می تواند آنالیز استاندارد استفاده شده در سفارش یا آنالیز روزانه را، به جز کد MI و
// اجزا و مواد اولیه آن، اصلاح کند (issue #126)
//
// The two lock rules above now hold for everyone but this exception: their delete outlines run as
// مصطفی and یاشار alike through the steps above, and so does the System Admin's MI code attempt
// («یاشار تلاش می کند کد MI …», through the browser). The corrections are active — یاشار edits in
// `/standard-boms`' edit dialog, saved directly (no correction confirmation, unlike issue #110's). A
// composition change has no control on that page (a standard BOM's composition is cloned from its
// product), so the two composition attempts go over HTTP. Preconditions and facts are the API's.

/** «<مورد> آنالیز استاندارد …» — what the outline corrects, as the Gherkin names it. A regular
 * expression, since a Cucumber expression's alternation can't hold several words; its actor group
 * is written `[^\s"]+`, because `[؀-ۿ]+` is the source of both `{actor}` and `{actorName}` and
 * Cucumber refuses to choose between them. */
const CORRECTABLE_ITEM = `(${CORRECTABLE_STANDARD_BOM_ITEMS.join('|')})`;

When(
  new RegExp(
    `^([^\\s"]+) ${CORRECTABLE_ITEM} آنالیز استاندارد "([^"]*)" را اصلاح می کند$`,
  ),
  async (actorName: string, item: string, miCode: string) => {
    await performAsTheSystemAdmin(NoteTheStandardBom(miCode));
    return actorCalled(actorName).attemptsTo(
      CorrectTheStandardBomItem(miCode, correctableItemFor(item)),
    );
  },
);

Then(
  new RegExp(`^${CORRECTABLE_ITEM} آنالیز استاندارد "([^"]*)" اصلاح شده باشد$`),
  (_item: string, miCode: string) =>
    performAsTheSystemAdmin(EnsureStandardBomWasCorrected(miCode)),
);

/** A composition attempt over HTTP: the standard BOM noted first, then the change sent. */
const triesToChangeTheMaterialsOf = async (
  actor: Actor,
  miCode: string,
  attempt: Task,
) => {
  await performAsTheSystemAdmin(NoteTheStandardBom(miCode));
  triedThrough('api');
  return actor.attemptsTo(attempt);
};

When(
  '{actor} تلاش می کند با اضافه کردن مواد اولیه به جز آنالیز استاندارد {string} را تغییر دهد',
  (actor: Actor, miCode: string) =>
    triesToChangeTheMaterialsOf(
      actor,
      miCode,
      AttemptToChangeTheMaterialsOfStandardBom.byAddingOne(miCode),
    ),
);

When(
  '{actor} تلاش می کند با حذف مواد اولیه از جز آنالیز استاندارد {string} را تغییر دهد',
  (actor: Actor, miCode: string) =>
    triesToChangeTheMaterialsOf(
      actor,
      miCode,
      AttemptToChangeTheMaterialsOfStandardBom.byRemovingOne(miCode),
    ),
);

// «آنالیز روزانه قبلی برند و متراژ استاندارد اصلاح شده را نشان می دهد» — the brand is part of the
// product name since issue #142, so only the standard length is corrected.

Then(
  'آنالیز روزانه {string} متراژ استاندارد {string} داشته باشد',
  (orderNumber: string, standardLength: string) =>
    performAsTheSystemAdmin(
      EnsureDailyBomShowsStandardLength(orderNumber, Number(standardLength)),
    ),
);

// «غیرفعال کردن آنالیز استاندارد مانع ثبت آنالیز روزانه جدید با آن نمی شود» — its `When` and `Then`
// are registring-bom's («… آنالیز روزانه جدیدی برای سفارش … با کد MI … ثبت می کند», «آنالیز روزانه
// جدیدی ثبت شده باشد»).

Given(
  '{actorName} آنالیز استاندارد {string} را غیرفعال کرده باشد',
  (personaName: string, miCode: string) =>
    correctStandardBomAsAPrecondition(personaName, miCode, { active: false }),
);

// «اصلاح آنالیز استاندارد با مقادیر قبل و بعد در رویدادهای سیستم ثبت می شود», and the next rule's
// example, which shares its weight precondition and its `When`.

Given(
  'اینکه وزن استاندارد مواد اولیه {string} جز {string} آنالیز استاندارد {string} برابر {string} باشد',
  (
    materialName: string,
    componentName: string,
    miCode: string,
    weight: string,
  ) =>
    performAsTheSystemAdmin(
      RegisterStandardBomWithStandardWeight(miCode, {
        componentName,
        materialName,
        weight: Number(weight),
      }),
    ),
);

When(
  '{actor} وزن استاندارد مواد اولیه {string} جز {string} آنالیز استاندارد {string} را به {string} اصلاح می کند',
  async (
    actor: Actor,
    materialName: string,
    componentName: string,
    miCode: string,
    weight: string,
  ) => {
    await performAsTheSystemAdmin(
      NoteTheStandardBom(miCode),
      NoteTheAuditLogBeforeTheCorrection(),
    );
    return actor.attemptsTo(
      CorrectStandardBom.using(miCode, {
        weights: [{ componentName, materialName, weight: Number(weight) }],
      }),
    );
  },
);

Then(
  'رویداد ویرایش آنالیز استاندارد {string} توسط {actorName} با وزن قبلی {string} و وزن جدید {string} ثبت شده باشد',
  (
    miCode: string,
    personaName: string,
    previousWeight: string,
    newWeight: string,
  ) =>
    performAsTheSystemAdmin(
      EnsureTheStandardWeightCorrectionWasLogged(miCode, personaName, {
        previousWeight,
        newWeight,
      }),
    ),
);

Then('رویدادهای قبلی تغییر نکرده باشند', () =>
  performAsTheSystemAdmin(EnsureTheEarlierAuditEntriesAreUnchanged()),
);

// قانون: اصلاح آنالیز استاندارد توسط مدیر سیستم، تصمیم ها و اطلاعات ثبت شده آنالیز های روزانه قبلی را
// تغییر نمی دهد (issue #126)
//
// The daily BOMs are registered on the standard BOM and reviewed by مصطفی into each row's status,
// then noted as they are; the `Then`s compare `GET boms/:id` with that note.

Given(
  'آنالیز های روزانه زیر با کد MI {string} ثبت شده باشند:',
  (miCode: string, table: DataTable) =>
    reviewedDailyBomsWereRegisteredOn(
      miCode,
      table.hashes().map((row) => ({
        orderNumber: row['شماره سفارش'],
        status: row['وضعیت تایید'],
      })),
    ),
);

Then(
  'وضعیت تایید، تایید\\/رد کننده و توضیحات مدیریت هر سه آنالیز روزانه تغییر نکرده باشد',
  () =>
    performAsTheSystemAdmin(EnsureTheReviewsOfTheNotedDailyBomsAreUnchanged()),
);

Then(
  'وزن مواد اولیه و جزئیات ویرایش هر سه آنالیز روزانه تغییر نکرده باشد',
  () =>
    performAsTheSystemAdmin(
      EnsureTheWeightsAndEditDetailsOfTheNotedDailyBomsAreUnchanged(),
    ),
);

Then('هیچ رویداد ویرایشی برای آن آنالیز های روزانه ثبت نشده باشد', () =>
  performAsTheSystemAdmin(EnsureNoEditEventRecordedForTheNotedDailyBoms()),
);

// قانون: تعریف آنالیز مشابه، آنالیز استاندارد جدید و مستقلی بر اساس اطلاعات یک آنالیز استاندارد
// موجود ثبت می کند و آنالیز مبنا را تغییر نمی دهد (issue #133)
//
// **UI** for every action, the «تلاش …» one included — the scenario is about the form: the source's
// row menu on `/standard-boms` («تعریف آنالیز مشابه») opens the new standard BOM form filled from it.
// Every action notes the source first (as یاشار, `record-dependencies.ts#NoteTheStandardBom`), so «…
// بدون تغییر …» compares with how it stood. «آنالیز استاندارد جدیدی ثبت نشده باشد» counts the source's
// MI code, the one the form opened with. The precondition and the facts go through the API as یاشار.
// «اینکه آنالیز روزانه ای بر اساس آنالیز استاندارد … ثبت شده باشد» is issue #130's step above, «پیغام
// خطای کد MI تکراری …» this feature's own, and «… بدون ذخیره از فرم ثبت آنالیز استاندارد انصراف می
// دهد» registring-product's (issue #128) — the same dialog, whichever page opened it.

/** Every similar-standard-BOM action: the source noted, the attempt remembered. */
const actsOnTheSimilarStandardBomOf = async (
  actor: Actor,
  sourceMiCode: string,
  attemptedMiCode: string,
  action: Task,
) => {
  await performAsTheSystemAdmin(NoteTheStandardBom(sourceMiCode));
  await noteTheStandardBomCount();
  rememberAttempt<Pick<NewStandardBomDetails, 'miCode'>>({
    miCode: attemptedMiCode,
  });
  return actor.attemptsTo(action);
};

When(
  '{actor} تعریف آنالیز مشابه {string} را انتخاب می کند',
  (actor: Actor, sourceMiCode: string) =>
    actsOnTheSimilarStandardBomOf(
      actor,
      sourceMiCode,
      sourceMiCode,
      OpenTheSimilarStandardBomFormOf(sourceMiCode),
    ),
);

Then(
  'آنالیز استاندارد {string} بدون تغییر در سیستم ثبت شده باشد',
  (miCode: string) =>
    performAsTheSystemAdmin(EnsureStandardBomIsUnchanged(miCode)),
);

// ---------------------------------------------------------------------------------------------
// Standard BOMs under the MI (plan `2026-12-07-manufacturing-information.md`): registered for an
// MI, a weight for every line of it, the newest the MI's current («جاری»), «فعال» the sales flag
// only, locked by the daily BOMs pinned to it. **UI** for the plain actions on `/standard-boms` —
// the form (MI chosen, its composition read-only, a weight per material) and the list's rows, told
// apart by «تاریخ ثبت» and «جاری»; **API** for every «تلاش …» the form can't express (an access
// attempt, a line outside the MI, a change of MI), every precondition (as یاشار) and every fact.
// A registration in a `When` lets a minute pass first, so it is the newest on the frozen clock.
// «(اینکه )آنالیز استاندارد … ثبت شده باشد», «… با وزن …», «آنالیز استاندارد جدیدی برای روش تولید
// … با وزن …» and «وزن استاندارد … برابر … باشد» are step-definitions/common.steps.ts's.

const ONE_MINUTE = 60_000;

const aMinutePasses = () => performAsTheSystemAdmin(LetTimePass(ONE_MINUTE));

When(
  '{actor} برای روش تولید {string} آنالیز استانداردی با وزن استاندارد مواد اولیه {string} جز {string} برابر {string} ثبت می کند',
  async (
    actor: Actor,
    miCode: string,
    materialName: string,
    _componentName: string,
    weight: string,
  ) => {
    await aMinutePasses();
    return actor.attemptsTo(
      RegisterStandardBom.using(miCode, { active: true }, [
        { materialName, weight: Number(weight) },
      ]),
    );
  },
);

When(
  '{actor} برای روش تولید {string} آنالیز استاندارد جدیدی با وضعیت {string} ثبت می کند',
  async (actor: Actor, miCode: string, status: string) => {
    await aMinutePasses();
    return actor.attemptsTo(
      RegisterStandardBom.using(miCode, { active: status === 'فعال' }),
    );
  },
);

Then(
  'آنالیز استاندارد {string} محصول {string} و متراژ استاندارد {string} را از روش تولید خود نشان دهد',
  (miCode: string, productName: string, standardLength: string) =>
    performAsAnObserverOtherThanTheActor(
      EnsureTheStandardBomShowsItsMi(
        miCode,
        productName,
        Number(standardLength),
      ),
    ),
);

Given(
  'اینکه یک آنالیز استاندارد برای روش تولید {string} ثبت شده باشد',
  (miCode: string) =>
    performAsTheSystemAdmin(
      RegisterMiUnlessRegistered({ miCode }),
      RegisterStandardBomForMi(miCode),
    ),
);

Given(
  'آنالیز استاندارد جدیدی برای روش تولید {string} ثبت شده باشد',
  (miCode: string) =>
    performAsTheSystemAdmin(
      RegisterMiUnlessRegistered({ miCode }),
      LetTimePass(ONE_MINUTE),
      RegisterStandardBomForMi(miCode),
    ),
);

Given(
  'اینکه آنالیز استاندارد {string} با وزن استاندارد مواد اولیه {string} جز {string} برابر {string} و توضیحات {string} ثبت شده باشد',
  (
    miCode: string,
    materialName: string,
    componentName: string,
    weight: string,
    description: string,
  ) =>
    performAsTheSystemAdmin(
      RegisterMiUnlessRegistered({ miCode }),
      RegisterStandardBomForMi(miCode, { description }, [
        { componentName, materialName, weight: Number(weight) },
      ]),
    ),
);

Given(
  '(اینکه )آنالیز استاندارد {string} با وضعیت {string} ثبت شده باشد',
  (miCode: string, status: string) =>
    performAsTheSystemAdmin(
      RegisterMiUnlessRegistered({ miCode }),
      RegisterStandardBomForMi(miCode, { active: status === 'فعال' }),
    ),
);

Given(
  'آنالیز استاندارد جدیدی برای روش تولید {string} با وضعیت {string} ثبت شده باشد',
  (miCode: string, status: string) =>
    performAsTheSystemAdmin(
      RegisterMiUnlessRegistered({ miCode }),
      LetTimePass(ONE_MINUTE),
      RegisterStandardBomForMi(miCode, { active: status === 'فعال' }),
    ),
);

/** On a Jalali day: the clock moved there (10:00 Tehran), the standard BOM registered by یاشار,
 * then the spotlight's session renewed — the jump expired it. */
const aStandardBomIsRegisteredOn = async (miCode: string, date: string) => {
  await asTheSystemAdminOn(
    date,
    RegisterMiUnlessRegistered({ miCode }),
    RegisterStandardBomForMi(miCode),
  );
  await renewTheSessionInTheSpotlight();
};

Given(
  'اینکه آنالیز استاندارد {string} در {string} ثبت شده باشد',
  aStandardBomIsRegisteredOn,
);

Given(
  'آنالیز استاندارد جدیدی برای روش تولید {string} در {string} ثبت شده باشد',
  aStandardBomIsRegisteredOn,
);

// The access-denied attempt goes over HTTP (the 403 is the backend's), counted first.
When(
  '{actor} تلاش می کند آنالیز استاندارد جدید برای روش تولید {string} ثبت کند',
  async (actor: Actor, miCode: string) => {
    await noteTheStandardBomCount();
    return actor.attemptsTo(AttemptToRegisterStandardBomForMiViaApi(miCode));
  },
);

// «اما وضعیت فعال بودن را مشخص نمی کند» (above) then submits the form this left open.
When(
  '{actor} اطلاعات آنالیز استاندارد جدید برای روش تولید {string} وارد میکند',
  async (actor: Actor, miCode: string) => {
    await noteTheStandardBomCount();
    rememberAttempt<Partial<NewStandardBomDetails>>({ miCode });
    return actor.attemptsTo(
      EnterNewStandardBomDetails(miCode, { active: undefined }),
    );
  },
);

// قانون: آنالیز استاندارد برای همه مواد اولیه روش تولید خود وزن استاندارد دارد و مواد اولیه ای بیرون
// از آن ندارد

When(
  '{actor} فرم ثبت آنالیز استاندارد جدید را برای روش تولید {string} باز می کند',
  (actor: Actor, miCode: string) =>
    actor.attemptsTo(OpenTheNewStandardBomFormForMi(miCode)),
);

/** «مواد اولیه "A" و "B" جز "C" و مواد اولیه "D" جز "E"» — each group's last quote its component. */
const linesNamedIn = (text: string): MiLine[] =>
  text
    .replace(/^مواد اولیه /, '')
    .split(' و مواد اولیه ')
    .flatMap((group) => {
      const quoted = [...group.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
      const componentName = quoted[quoted.length - 1];
      return quoted
        .slice(0, -1)
        .map((materialName) => ({ componentName, materialName }));
    });

Then(/^فرم برای (مواد اولیه .+) وزن استاندارد بخواهد$/, (lines: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheFormAsksForTheWeightsOf(linesNamedIn(lines)),
  ),
);

Then('اجزا و مواد اولیه آن فرم قابل تغییر نباشند', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheCompositionOfTheStandardBomFormIsLocked(),
  ),
);

When(
  '{actor} برای روش تولید {string} آنالیز استانداردی فقط با وزن استاندارد مواد اولیه {string} جز {string} ثبت می کند',
  async (
    actor: Actor,
    miCode: string,
    materialName: string,
    componentName: string,
  ) => {
    await noteTheStandardBomCount();
    return actor.attemptsTo(
      RegisterStandardBomWithOnlyTheWeightsOf(miCode, [
        { componentName, materialName },
      ]),
    );
  },
);

Then(
  'پیغام خطای وزن استاندارد مواد اولیه {string} جز {string} نشان داده شود',
  (materialName: string, componentName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheStandardWeightErrorIsShownFor({ componentName, materialName }),
    ),
);

When(
  '{actor} تلاش می کند برای روش تولید {string} آنالیز استانداردی با وزن استاندارد مواد اولیه {string} جز {string} ثبت کند',
  async (
    actor: Actor,
    miCode: string,
    materialName: string,
    componentName: string,
  ) => {
    await noteTheStandardBomCount();
    return actor.attemptsTo(
      AttemptToRegisterStandardBomWithALineOutsideTheMi(miCode, {
        componentName,
        materialName,
      }),
    );
  },
);

Then(
  'پیغام خطای نبودن مواد اولیه {string} جز {string} در روش تولید {string} نشان داده شود',
  (_materialName: string, _componentName: string, _miCode: string) =>
    actorInTheSpotlight().attemptsTo(EnsureToldTheLineIsNotInTheMi()),
);

// قانون: آخرین آنالیز استاندارد ثبت شده هر روش تولید، آنالیز استاندارد جاری آن است

Then(
  'آنالیزهای استاندارد روش تولید {string} به صورت زیر باشند:',
  (miCode: string, table: DataTable) => {
    const [weightColumn] = table.raw()[0];
    return performAsAnObserverOtherThanTheActor(
      EnsureTheStandardBomsOfMiAre(
        miCode,
        lineNamedByTheHeader(weightColumn),
        table.hashes().map((row) => ({
          weight: Number(row[weightColumn]),
          current: currentFrom(row['جاری']),
        })),
      ),
    );
  },
);

When('{actor} لیست آنالیزهای استاندارد را مشاهده می کند', (actor: Actor) =>
  actor.attemptsTo(ViewTheStandardBomList()),
);

Then(
  'در لیست آنالیزهای استاندارد ردیف های زیر برای کد MI {string} دیده شود:',
  (miCode: string, table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheListShowsTheRowsOfMi(miCode, table.hashes()),
    ),
);

/** A deletion of the current or previous standard BOM of an MI, through its list row — the
 * standard BOM noted first, for «… از سیستم حذف نشده باشد». */
const deletesTheStandardBomOfMi = async (
  actor: Actor,
  miCode: string,
  which: WhichStandardBom,
) => {
  await noteTheStandardBomOfMi(miCode, which);
  triedThrough('browser');
  return actor.attemptsTo(DeleteTheStandardBomOfMi(miCode, which));
};

When(
  '{actor} آنالیز استاندارد جاری روش تولید {string} را حذف می کند',
  (actor: Actor, miCode: string) =>
    deletesTheStandardBomOfMi(actor, miCode, 'current'),
);

When(
  '{actor} آنالیز استاندارد قبلی روش تولید {string} را حذف می کند',
  (actor: Actor, miCode: string) =>
    deletesTheStandardBomOfMi(actor, miCode, 'previous'),
);

When(
  '{actor} تلاش می کند آنالیز استاندارد قبلی روش تولید {string} را حذف کند',
  (actor: Actor, miCode: string) =>
    deletesTheStandardBomOfMi(actor, miCode, 'previous'),
);

Then(
  'آنالیز استاندارد قبلی روش تولید {string} از سیستم حذف نشده باشد',
  (_miCode: string) =>
    performAsAnObserverOtherThanTheActor(
      EnsureTheStandardBomAimedAtIsStillRegistered(),
    ),
);

Then(
  'به او گفته شود که آنالیز استاندارد در {int} آنالیز روزانه {string} استفاده شده است',
  (count: number, orderNumber: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheRecordIsUsedIn({
        kind: 'daily-bom',
        count,
        name: orderNumber,
      }),
    ),
);

Then(
  'روش تولید {string} فقط یک آنالیز استاندارد داشته باشد',
  (miCode: string) =>
    performAsAnObserverOtherThanTheActor(EnsureMiStandardBomCount(miCode, 1)),
);

const holds = (
  miCode: string,
  which: WhichStandardBom,
  stated: StatedStandardBom,
) =>
  performAsAnObserverOtherThanTheActor(
    EnsureTheStandardBomOfMiHolds(miCode, which, stated),
  );

Then(
  'آنالیز استاندارد جاری روش تولید {string} وزن استاندارد مواد اولیه {string} جز {string} برابر {string} داشته باشد',
  (
    miCode: string,
    materialName: string,
    componentName: string,
    weight: string,
  ) =>
    holds(miCode, 'current', {
      line: { componentName, materialName, weight: Number(weight) },
    }),
);

Then(
  'آنالیز استاندارد جاری روش تولید {string} وزن استاندارد مواد اولیه {string} جز {string} برابر {string} و توضیحات {string} داشته باشد',
  (
    miCode: string,
    materialName: string,
    componentName: string,
    weight: string,
    description: string,
  ) =>
    holds(miCode, 'current', {
      line: { componentName, materialName, weight: Number(weight) },
      description,
    }),
);

// قانون: وضعیت فعال بودن، که برای فروش است، مستقل از جاری بودن آنالیز استاندارد است

Then(
  'آنالیز استاندارد جاری روش تولید {string} {string} باشد',
  (miCode: string, status: string) =>
    holds(miCode, 'current', { active: status === 'فعال' }),
);

Then(
  'آنالیز استاندارد قبلی روش تولید {string} همچنان {string} باشد',
  (miCode: string, status: string) =>
    holds(miCode, 'previous', { active: status === 'فعال' }),
);

// قانون: آنالیز استانداردی که هیچ آنالیز روزانه ای با آن مقایسه نمی شود، حتی اگر روش تولید آن در
// سفارش باشد، قابل ویرایش و حذف است — the plain edit dialog, saved directly.

When(
  '{actor} وزن استاندارد مواد اولیه {string} جز {string} آنالیز استاندارد {string} را به {string} تغییر می دهد',
  async (
    actor: Actor,
    materialName: string,
    componentName: string,
    miCode: string,
    weight: string,
  ) => {
    await performAsTheSystemAdmin(NoteTheStandardBom(miCode));
    return actor.attemptsTo(
      CorrectStandardBom.using(miCode, {
        weights: [{ componentName, materialName, weight: Number(weight) }],
      }),
    );
  },
);

Then(
  'آنالیز روزانه {string} همچنان با کد MI {string} باشد',
  (orderNumber: string, miCode: string) =>
    performAsAnObserverOtherThanTheActor(
      EnsureDailyBomHasMiCode(orderNumber, miCode),
    ),
);

// «مدیر سیستم هم روش تولید … آنالیز استاندارد استفاده شده را نمی تواند تغییر دهد» — the form has no
// control for the MI, so `PATCH standard-boms/:id` naming another MI, over HTTP.
When(
  '{actor} تلاش می کند روش تولید آنالیز استاندارد {string} را تغییر دهد',
  async (actor: Actor, miCode: string) => {
    await performAsTheSystemAdmin(NoteTheStandardBom(miCode));
    triedThrough('api');
    return actor.attemptsTo(AttemptToMoveTheStandardBomToAnotherMi(miCode));
  },
);

// قانون: روش تولید آنالیز استاندارد پس از ثبت تغییر نمی کند، حتی وقتی هیچ آنالیز روزانه ای با آن
// مقایسه نمی شود (issue #146) — the same request, naming the MI; on a standard BOM nothing is pinned
// to, a 400 rather than the 409, whoever asks.
When(
  '{actor} تلاش می کند روش تولید آنالیز استاندارد {string} را به {string} تغییر دهد',
  async (actor: Actor, miCode: string, toMiCode: string) => {
    await performAsTheSystemAdmin(NoteTheStandardBom(miCode));
    triedThrough('api');
    return actor.attemptsTo(
      AttemptToMoveTheStandardBomToAnotherMi(miCode, toMiCode),
    );
  },
);

Then('پیغام خطای ثابت بودن روش تولید آنالیز استاندارد نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheStandardBomKeepsItsMi()),
);

// قانون: تعریف آنالیز مشابه … (the MI's new current standard BOM)

When(
  '{actor} آنالیز مشابه {string} را با وزن استاندارد مواد اولیه {string} جز {string} برابر {string} ثبت می کند',
  async (
    actor: Actor,
    sourceMiCode: string,
    materialName: string,
    componentName: string,
    weight: string,
  ) => {
    await aMinutePasses();
    return actsOnTheSimilarStandardBomOf(
      actor,
      sourceMiCode,
      sourceMiCode,
      RegisterSimilarStandardBom(sourceMiCode, {
        componentName,
        materialName,
        weight,
      }),
    );
  },
);

Then(
  'فرم ثبت آنالیز استاندارد جدید برای روش تولید {string} با اطلاعات آنالیز استاندارد {string} باز شود',
  (miCode: string, sourceMiCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheNewStandardBomFormShowsStandardBom(miCode, sourceMiCode),
    ),
);

Then(
  'آنالیز استاندارد قبلی روش تولید {string} بدون تغییر در سیستم ثبت شده باشد',
  (miCode: string) =>
    performAsTheSystemAdmin(EnsureThePreviousStandardBomIsAsNoted(miCode)),
);
