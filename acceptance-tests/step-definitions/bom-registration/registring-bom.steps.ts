import { Before, DataTable, Given, When, Then } from '@cucumber/cucumber';
import { Actor, actorCalled, actorInTheSpotlight } from '@serenity-js/core';
import {
  RegisterStandardBomForProductUnlessRegistered,
  RegisterStandardBomWithMiCodeUnlessRegistered,
  RegisterStandardBomWithStandardWeights,
} from '../../screenplay/bom-registration/register-standard-bom';
import {
  ConfirmThePreview,
  EnsureBomUnchangedSinceRegistration,
  EnsurePreviewClosed,
  EnsurePreviewShows,
  EnsureRegisteredThenEditedInTheAuditLog,
  RegisterBomAndSeeItsPreview,
} from '../../screenplay/bom-registration/bom-preview';
import {
  LogInAsPersona,
  LogInAsPersonaUnlessLoggedIn,
  realNameFor,
} from '../../screenplay/common/personas';
import { theStandardBomRegisteredWithMiCode } from '../../screenplay/bom-registration/standard-bom-details';
import {
  NewBomDetails,
  freshBomDetailsFor,
  freshOrderNumber,
  freshTrackingNumber,
  rememberAttempt,
  theAttempt,
  theLastRegisteredBom,
} from '../../screenplay/bom-registration/bom-details';
import {
  AttemptToRegisterBomForMiCodeViaApi,
  AttemptToRegisterBomForOrderViaApi,
  AttemptToRegisterLeavingAllMaterialWeightsEmpty,
  AttemptToRegisterLeavingTrackingNumberEmpty,
  AttemptToRegisterWithAllMaterialWeightsZero,
  EnsureBomWasRegistered,
  EnsureBomWasRegisteredFor,
  EnsureBomWasRegisteredWith,
  EnsureNewBomWasNotRegistered,
  EnterNewBomDetails,
  RegisterBom,
  RegisterBomAndRememberIt,
} from '../../screenplay/bom-registration/register-bom';
import { EnsureInvalidMaterialWeightErrorShown } from '../../screenplay/bom-registration/bom-form';
import {
  AttemptToChangeMiCodeOfDailyBom,
  dailyBomsAreRegisteredForOrder,
  EnsureDailyBomHasMiCode,
  EnsureDailyBomIsAsRegistered,
  EnsureNewBomWasRegisteredForOrder,
  EnsureToldTheMiCodeIsNotOnTheOrder,
  EnsureToldTheOrderIsNotDefined,
} from '../../screenplay/bom-registration/daily-bom-order';
import { defineOrderAsTheSystemAdminUnlessDefined } from '../../screenplay/planning/define-order';
import { theOrderNumbered } from '../../screenplay/planning/order-details';
import {
  performAsAnObserverOtherThanTheActor,
  performAsTheSystemAdmin,
} from '../../screenplay/common/observer';
import { LetTimePass } from '../../screenplay/common/clock';
import {
  EnsureDailyBomApprovalStatusIs,
  EnsureDailyBomIsComparedWith,
  EnsureDailyBomIsUnpinned,
  reviewDailyBomIntoStatusAsAPrecondition,
} from '../../screenplay/bom-registration/daily-bom-pinning';
import { EnsurePreviewSaysInsteadOfTheDifferences } from '../../screenplay/bom-registration/bom-preview';
import {
  RegisterStandardBom,
  RegisterStandardBomForMi,
} from '../../screenplay/bom-registration/register-standard-bom';
import { theLastRegisteredStandardBom } from '../../screenplay/bom-registration/standard-bom-details';
import { DeleteStandardBom } from '../../screenplay/bom-registration/delete-standard-bom';
import { RegisterMiUnlessRegistered } from '../../screenplay/bom-registration/manufacturing-instruction';
import { declareTheMiHasNoStandardBom } from '../../screenplay/bom-registration/manufacturing-instruction-records';
import { theOrderNumberIsTypedInto } from '../../screenplay/common/order-number-form-context';
import { theMiCodeErrorIsAbout } from '../../screenplay/common/mi-code-error-context';
import {
  AttemptToClearDescription,
  AttemptToClearOrderNumber,
  AttemptToClearTrackingNumber,
  AttemptToClearWeightOfOneMaterial,
  AttemptToZeroWeightOfOneMaterial,
  EditBom,
  EnsureBomIsStoredWith,
  EnsureBomWasEditedWith,
  EnsureBomWasNotEdited,
} from '../../screenplay/bom-registration/edit-bom';
import {
  DeleteBom,
  EnsureBomWasDeleted,
  EnsureBomWasNotDeleted,
} from '../../screenplay/bom-registration/delete-bom';
import { setCurrentEditTarget } from '../../screenplay/common/edit-target';
import { trackingNumberTypedFor } from '../../screenplay/common/tracking-number-error-context';
import {
  AttemptToClearTheSampleLength,
  ChangeTheSampleLengthOfThatDailyBom,
  EnsureInvalidSampleLengthErrorShown,
  EnsureSampleLengthOfThatDailyBomIs,
  EnsureTheNewDailyBomWasRegisteredWith,
  noteTheLinesNamedIn,
  RegisterDailyBomFromBeforeTheSampleLength,
  RegisterDailyBomWithSample,
  SetUpTheSampleLength,
  SubmitTheBomFormWithSampleLength,
  theCompositionTheScenarioNames,
  WeighedLine,
  weightsOf,
} from '../../screenplay/bom-registration/sample-length';
import { freshWeightInGrams } from '../../screenplay/bom-registration/bom-details';
import {
  aWeightChange,
  ChangeThatDailyBom,
  EnsureMaterialWeightOfThatDailyBomIs,
} from '../../screenplay/bom-analyzing/daily-bom-edit-details';

// Issue #143: the background's standard BOM is composed of the lines the scenario names
// («مواد اولیه "مسی" جز "مغزی"»), read off the pickle before the background runs — see
// `sample-length.ts#noteTheLinesNamedIn`. Every pickle is read: only this feature's and
// resampling-bom's background state «آنالیز استانداردی با کد MI … در سیستم ثبت شده باشد», the one
// step the note is for, and a scenario naming no line leaves the composition fresh.
Before(({ pickle }) =>
  noteTheLinesNamedIn(pickle.steps.map((step) => step.text)),
);

// پیش زمینه
//
// The very first line — running before either background line that names an actor — so there's
// nobody in the spotlight yet to act as. یاشار (the one persona the backend seeds on startup —
// `screenplay/common/personas.ts`) registers a fresh product and a standard BOM for it instead, the
// same way `step-definitions/common.steps.ts`'s own "اینکه محصول ... ثبت شده باشد" Given already
// borrows یاشار's own actor object for test-data setup that has to happen before the scenario's real
// actor is known.
//
// Idempotent within a scenario: the Persian-digit rules' examples repeat this background line
// verbatim, and a second standard BOM with the same MI code would be refused as a duplicate. The
// precondition only has to be *true*, so the second call finds it already is and reuses it
// (`RegisterStandardBomWithMiCodeUnlessRegistered`).
Given(
  'اینکه آنالیز استانداردی با کد MI {string} در سیستم ثبت شده باشد',
  async (miCode: string) => {
    const admin = actorCalled('یاشار');
    await admin.attemptsTo(LogInAsPersona('یاشار'));
    await admin.attemptsTo(
      RegisterStandardBomWithMiCodeUnlessRegistered(
        miCode,
        undefined,
        theCompositionTheScenarioNames(),
      ),
    );
  },
);

// سناریو: ثبت آنالیز روزانه جدید
//
// Also «ثبت آنالیز روزانه برای کد MI وارد شده با رقم فارسی»: the MI code is typed as given
// («۰۰۰۱»), and the standard BOM it means is the one registered as «0001» —
// `theStandardBomRegisteredWithMiCode` treats the two as one value.

When(
  '{actor} آنالیز روزانه جدید برای کد MI {string} ثبت می کند',
  async (actor: Actor, miCode: string) => {
    const standardBom = theStandardBomRegisteredWithMiCode(miCode);
    // The UI-driven draft never needs real master ids: the "new daily BOM" form clones the chosen
    // standard BOM's own composition once its MI code is chosen — see
    // `register-bom.ts#EnterNewBomDetails`'s own comment. Since issue #101 the MI code is chosen
    // from the order's codes, not typed, so «۰۰۰۱» and «0001» pick the same option; the fresh order
    // the details carry is defined with it first.
    const details = freshBomDetailsFor(standardBom, []);
    rememberAttempt<NewBomDetails>(details);
    await theOrderIsDefinedFor(details.orderNumber, standardBom.miCode);
    return actor.attemptsTo(RegisterBom.using(standardBom, details));
  },
);

/** Issue #101: a daily BOM is registered — or moved — only onto a defined order holding its MI
 * code. Every older scenario here registers or edits onto a fresh order number its Gherkin never
 * mentions, so that order is made true first, by the System Admin, keeping the spotlight. */
const theOrderIsDefinedFor = (orderNumber: string, miCode: string) =>
  defineOrderAsTheSystemAdminUnlessDefined(orderNumber, [miCode]);

Then('آنالیز روزانه جدیدی ثبت شده باشد', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureBomWasRegistered(theAttempt<NewBomDetails>().orderNumber),
  ),
);

// سناریو: ویرایش آنالیز روزانه
//
// This Given ("اینکه یک آنالیز روزانه برای کد MI ... در سیستم ثبت شده باشد") is shared,
// byte-for-byte, by every other scenario/example below that also needs a pre-existing daily BOM to
// act on (delete, both access-denied edit/delete examples, and every "پاک کردن"/"صفر" example).

const aDailyBomIsRegisteredFor = (miCode: string) => {
  const standardBom = theStandardBomRegisteredWithMiCode(miCode);
  return actorInTheSpotlight().attemptsTo(
    RegisterBomAndRememberIt(standardBom),
  );
};

Given(
  'اینکه یک آنالیز روزانه برای کد MI {string} در سیستم ثبت شده باشد',
  aDailyBomIsRegisteredFor,
);

// The same precondition as an «و» continuation («ویرایش شماره سفارش با رقم فارسی»), which drops
// the «اینکه» — see the top of `step-definitions/common.steps.ts`.
Given(
  'یک آنالیز روزانه برای کد MI {string} در سیستم ثبت شده باشد',
  aDailyBomIsRegisteredFor,
);

When('{actor} آن را ویرایش می کند', async (actor: Actor) => {
  setCurrentEditTarget('bom');
  const target = theLastRegisteredBom();
  const changes: Partial<NewBomDetails> = { orderNumber: freshOrderNumber() };
  rememberAttempt<Partial<NewBomDetails>>(changes);
  await theOrderIsDefinedFor(changes.orderNumber!, target.miCode);
  return actor.attemptsTo(EditBom.using(target.orderNumber, changes));
});

// "اطلاعات ویرایش شده در سیستم ثبت شده باشد" is defined in
// step-definitions/bom-registration/common.steps.ts (shared, byte-for-byte, with
// registring-standard-bom.feature's own "ویرایش آنالیز استاندارد" scenario — dispatches on
// `screenplay/common/edit-target.ts`'s `currentEditTarget()`, set above).

// سناریو: حذف آنالیز روزانه

When('{actor} آن را حذف می کند', (actor: Actor) =>
  actor.attemptsTo(DeleteBom.using(theLastRegisteredBom().orderNumber)),
);

Then('آن آنالیز روزانه از سیستم حذف شده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureBomWasDeleted()),
);

// قانون: فقط بازرس کنترل کیفیت، مدیریت و مدیر سیستم مجاز به ثبت، ویرایش یا حذف آنالیز روزانه هستند
// (پیغام خطای عدم دسترسی نشان داده شود — تعریف شده در step-definitions/common.steps.ts)

When(
  '{actor} تلاش می کند آنالیز روزانه جدید برای کد MI {string} ثبت کند',
  (actor: Actor, miCode: string) => {
    const standardBom = theStandardBomRegisteredWithMiCode(miCode);
    return actor.attemptsTo(AttemptToRegisterBomForMiCodeViaApi(standardBom));
  },
);

Then('آنالیز روزانه جدیدی ثبت نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureNewBomWasNotRegistered()),
);

When('{actor} تلاش می کند آن را ویرایش کند', (actor: Actor) =>
  actor.attemptsTo(
    EditBom.viaApiUsing(theLastRegisteredBom().id, {
      orderNumber: 'تلاش-بدون-دسترسی',
    }),
  ),
);

Then('آنالیز روزانه ویرایش نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureBomWasNotEdited()),
);

When('{actor} تلاش می کند آن را حذف کند', (actor: Actor) =>
  actor.attemptsTo(DeleteBom.viaApiUsing(theLastRegisteredBom().id)),
);

Then('آن آنالیز روزانه از سیستم حذف نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureBomWasNotDeleted()),
);

// قانون: یک آنالیز روزانه باید شماره سفارش داشته باشد
//
// «اما شماره سفارش را خالی میگذارد» and «پیغام خطای شماره سفارش نشان داده شود» are said of the
// order form too (registring-order), so they live in step-definitions/common.steps.ts and dispatch
// on `common/order-number-form-context.ts`, which the two «… وارد میکند» / «… پاک می کند» steps
// here set to `daily-bom`.

/** «اطلاعات آنالیز (روزانه) جدید برای کد MI … وارد میکند» — the form filled on a defined order,
 * not submitted yet. */
const entersNewDailyBomDetails = async (actor: Actor, miCode: string) => {
  theOrderNumberIsTypedInto('daily-bom');
  const standardBom = theStandardBomRegisteredWithMiCode(miCode);
  const details = freshBomDetailsFor(standardBom, []);
  rememberAttempt<NewBomDetails>(details);
  await theOrderIsDefinedFor(details.orderNumber, standardBom.miCode);
  return actor.attemptsTo(EnterNewBomDetails(standardBom, details));
};

When(
  '{actor} اطلاعات آنالیز جدید برای کد MI {string} وارد میکند',
  entersNewDailyBomDetails,
);

Then('آنالیز جدیدی ثبت نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureNewBomWasNotRegistered()),
);

When('{actor} شماره شفارش آن را پاک می کند', (actor: Actor) => {
  theOrderNumberIsTypedInto('daily-bom');
  return actor.attemptsTo(
    AttemptToClearOrderNumber(theLastRegisteredBom().orderNumber),
  );
});

// قانون: یک آنالیز روزانه باید شماره ردیابی داشته باشد
//
// This When ("{actor} اطلاعات آنالیز روزانه جدید برای کد MI ... وارد میکند") is shared,
// byte-for-byte, with both material-weight rules below.

When(
  '{actor} اطلاعات آنالیز روزانه جدید برای کد MI {string} وارد میکند',
  entersNewDailyBomDetails,
);

When('شماره ردیابی را خالی میگذارد', () => {
  trackingNumberTypedFor('daily-bom-form');
  const changes: NewBomDetails = {
    ...theAttempt<NewBomDetails>(),
    trackingNumber: '',
  };
  rememberAttempt<NewBomDetails>(changes);
  return actorInTheSpotlight().attemptsTo(
    AttemptToRegisterLeavingTrackingNumberEmpty(),
  );
});

// «پیغام خطای شماره ردیابی نشان داده شود» is also recording-qc-execution's (issue #119), so it
// lives in step-definitions/common.steps.ts and dispatches on
// `common/tracking-number-error-context.ts`, which the two steps here set.

When('{actor} شماره ردیابی آن را پاک می کند', (actor: Actor) => {
  trackingNumberTypedFor('daily-bom-form');
  return actor.attemptsTo(
    AttemptToClearTrackingNumber(theLastRegisteredBom().orderNumber),
  );
});

// قانون: وزن مواد اولیه نمیتواند ثبت نشود

When('وزن هر یک از مواد اولیه ها را خالی میگذارد', () => {
  const attempted = theAttempt<NewBomDetails>();
  return actorInTheSpotlight().attemptsTo(
    AttemptToRegisterLeavingAllMaterialWeightsEmpty({
      id: attempted.standardBomId,
      miCode: attempted.miCode,
    }),
  );
});

Then('پیغام خطای وزن مواد اولیه نامعتبر نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureInvalidMaterialWeightErrorShown()),
);

When('{actor} وزن یکی از مواد اولیه آن را پاک می کند', (actor: Actor) =>
  actor.attemptsTo(
    AttemptToClearWeightOfOneMaterial.using(theLastRegisteredBom().orderNumber),
  ),
);

Then('پیغام خطای وزن مواد اولیه نامعتبر داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureInvalidMaterialWeightErrorShown()),
);

// قانون: وزن مواد اولیه نمیتواند صفر باشد

When('وزن هر یک از مواد اولیه ها را صفر میگذارد', () => {
  const attempted = theAttempt<NewBomDetails>();
  return actorInTheSpotlight().attemptsTo(
    AttemptToRegisterWithAllMaterialWeightsZero({
      id: attempted.standardBomId,
      miCode: attempted.miCode,
    }),
  );
});

When('{actor} وزن یکی از مواد اولیه آن را صفر می کند', (actor: Actor) =>
  actor.attemptsTo(
    AttemptToZeroWeightOfOneMaterial(theLastRegisteredBom().orderNumber),
  ),
);

// قانون: یک آنالیز میتواند توضیحات نداشته باشد

When('توضیحات را خالی میگذراد', () => {
  // No-op: the preceding "ثبت می کند" step (shared with the top-level scenario) already
  // registered the daily BOM using `freshBomDetailsFor`'s defaults, which never set a description
  // unless explicitly overridden — there is nothing left here to leave empty.
});

Then('آنالیز جدیدی ثبت شده باشد', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureBomWasRegistered(theAttempt<NewBomDetails>().orderNumber),
  ),
);

When('{actor} توضیحیات آن را پاک می کند', (actor: Actor) =>
  actor.attemptsTo(
    AttemptToClearDescription(theLastRegisteredBom().orderNumber),
  ),
);

Then('آنالیز روزانه ویرایش شده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureBomWasEditedWith({ description: '' })),
);

// قانون: پس از ثبت آنالیز روزانه، پیش نمایش اختلاف وزن مواد اولیه آن با آنالیز استاندارد به کاربر
// نشان داده می شود
//
// Reused from above: "آنالیز روزانه جدیدی ثبت شده باشد", "آنالیز روزانه ویرایش نشده باشد" and
// "پیغام خطای وزن مواد اولیه نامعتبر نشان داده شود"; "اطلاعات ویرایش شده در سیستم ثبت شده باشد"
// lives in common.steps.ts.

// Runs after the background, so the actor in the spotlight is the background's نیکروش; borrowing
// یاشار moves it, and the active When that follows names its actor and takes it back.
Given(
  'اینکه آنالیز استاندارد زیر با وزن استاندارد مواد اولیه اش در سیستم ثبت شده باشد:',
  (table: DataTable) => {
    const rows = table.hashes();
    return actorCalled('یاشار').attemptsTo(
      RegisterStandardBomWithStandardWeights(
        rows[0]['کد MI'],
        rows.map((row) => ({
          componentName: row['نام جز'],
          materialName: row['نام مواد اولیه'],
          standardWeightInGrams: Number(row['وزن استاندارد مواد اولیه']),
        })),
      ),
    );
  },
);

// Issue #143: the table gives each line's *sample* weight («وزن نمونه»), measured on a sample of
// the stated length; the preview then shows the per-metre weights the system worked out. Also
// «محاسبه وزن یک متر همه مواد اولیه یک نمونه», whose «پی وی سی» sits in two components.
When(
  '{actor} آنالیز روزانه زیر را با طول نمونه {string} سانتی متر برای کد MI {string} ثبت می کند:',
  async (
    actor: Actor,
    sampleLength: string,
    miCode: string,
    table: DataTable,
  ) => {
    const standardBom = theStandardBomRegisteredWithMiCode(miCode);
    const details = freshBomDetailsFor(standardBom, [], {
      sampleLength: Number(sampleLength),
    });
    rememberAttempt<NewBomDetails>(details);
    await theOrderIsDefinedFor(details.orderNumber, standardBom.miCode);
    return actor.attemptsTo(
      RegisterDailyBomWithSample.using(
        standardBom,
        details,
        weightsOf(weighedLinesFrom(table, 'وزن نمونه'), () => {
          throw new Error(
            'The table gives no sample weight for one of the lines.',
          );
        }),
      ),
    );
  },
);

/** A «نام جز | نام مواد اولیه | <weight column>» table, line by line. */
const weighedLinesFrom = (table: DataTable, column: string): WeighedLine[] =>
  table.hashes().map((row) => ({
    componentName: row['نام جز'],
    materialName: row['نام مواد اولیه'],
    weight: Number(row[column]),
  }));

Then(
  'پیش نمایش اختلاف وزن زیر به {actor} نشان داده شود',
  (actor: Actor, table: DataTable) =>
    actor.attemptsTo(
      EnsurePreviewShows(
        table.hashes().map((row) => ({
          componentName: row['نام جز'],
          materialName: row['نام مواد اولیه'],
          weight: row['وزن مواد اولیه'],
          difference: row['اختلاف وزن'],
          direction: row['جهت اختلاف'],
        })),
      ),
    ),
);

// Shared with daily-bom-edit-details.feature, whose background registers neither a standard BOM with
// this MI code nor a session for the actor — so both are made true here first (each a no-op after
// this feature's own background), the standard BOM by یاشار without moving the spotlight.
Given(
  'اینکه {actor} آنالیز روزانه جدیدی برای کد MI {string} ثبت کرده و پیش نمایش آن به او نشان داده شده باشد',
  async (actor: Actor, miCode: string) => {
    await actorCalled('یاشار').attemptsTo(
      LogInAsPersona('یاشار'),
      RegisterStandardBomWithMiCodeUnlessRegistered(miCode),
    );
    const performer = actorCalled(actor.name);
    const standardBom = theStandardBomRegisteredWithMiCode(miCode);
    const details = freshBomDetailsFor(standardBom, []);
    rememberAttempt<NewBomDetails>(details);
    return performer.attemptsTo(
      LogInAsPersona(actor.name),
      RegisterBomAndSeeItsPreview(standardBom, details),
    );
  },
);

When('{actor} پیش نمایش را تایید می کند', (actor: Actor) =>
  actor.attemptsTo(ConfirmThePreview()),
);

Then('پیش نمایش بسته شده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsurePreviewClosed()),
);

Then('آنالیز روزانه بدون تغییر در سیستم ثبت شده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureBomUnchangedSinceRegistration()),
);

When(
  '{actor} از پیش نمایش آن آنالیز روزانه را ویرایش می کند',
  async (actor: Actor) => {
    setCurrentEditTarget('bom');
    const changes: Partial<NewBomDetails> = { orderNumber: freshOrderNumber() };
    rememberAttempt<Partial<NewBomDetails>>(changes);
    await theOrderIsDefinedFor(
      changes.orderNumber!,
      theLastRegisteredBom().miCode,
    );
    return actor.attemptsTo(EditBom.fromThePreview(changes));
  },
);

// «… از پیش نمایش وزن یکی از مواد اولیه آن را با دلیل «…» تغییر می دهد» (daily-bom-edit-details.feature)
// is defined in daily-bom-edit-details.steps.ts; its «اطلاعات ویرایش شده در سیستم ثبت شده باشد» is
// the shared one in common.steps.ts, which this sets up the same way as the `When` above.

// Both events are the spotlight actor's (نیکروش registered and edited), but reading the audit log
// is the system admin's — یاشار, signed in by the background's first line.
Then(
  'رویداد ثبت و سپس رویداد ویرایش آن آنالیز روزانه در رویدادهای سیستم دیده شود',
  () => {
    const editor = actorInTheSpotlight().name;
    return actorCalled('یاشار').attemptsTo(
      EnsureRegisteredThenEditedInTheAuditLog(realNameFor(editor)),
    );
  },
);

When(
  '{actor} از پیش نمایش وزن یکی از مواد اولیه آن را پاک می کند',
  (actor: Actor) =>
    actor.attemptsTo(AttemptToClearWeightOfOneMaterial.fromThePreview()),
);

// قانون: رقم های شماره سفارش، شماره ردیابی و توضیحات آنالیز روزانه با رقم انگلیسی ثبت می شوند،
// حتی اگر با رقم فارسی وارد شوند
//
// The outline's «<فیلد>» expands to three different sentences, so each field gets its own pair of
// definitions over one shared implementation. The «ثبت می کند» is active — the form, typed as
// given; the «ثبت شده باشد» reads the stored value back from `GET boms`, so it proves what the
// system kept rather than what was typed (the preview dialog that a registration leaves open hides
// the list anyway — `acceptance-tests/CLAUDE.md`). «ثبت آنالیز روزانه با رقم انگلیسی» is the same
// pair with a Latin-digit value.

type TypedBomField = 'orderNumber' | 'trackingNumber' | 'description';

const registersADailyBomWith =
  (field: TypedBomField) =>
  async (actor: Actor, miCode: string, value: string) => {
    const standardBom = theStandardBomRegisteredWithMiCode(miCode);
    const details = freshBomDetailsFor(standardBom, [], { [field]: value });
    rememberAttempt<NewBomDetails>(details);
    await theOrderIsDefinedFor(details.orderNumber, standardBom.miCode);
    return actor.attemptsTo(RegisterBom.using(standardBom, details));
  };

const aDailyBomWasRegisteredWith = (field: TypedBomField) => (value: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureBomWasRegisteredWith(theAttempt<NewBomDetails>(), field, value),
  );

When(
  '{actor} آنالیز روزانه جدیدی برای کد MI {string} با شماره سفارش {string} ثبت می کند',
  registersADailyBomWith('orderNumber'),
);

When(
  '{actor} آنالیز روزانه جدیدی برای کد MI {string} با شماره ردیابی {string} ثبت می کند',
  registersADailyBomWith('trackingNumber'),
);

When(
  '{actor} آنالیز روزانه جدیدی برای کد MI {string} با توضیحات {string} ثبت می کند',
  registersADailyBomWith('description'),
);

Then(
  'آنالیز روزانه جدیدی با شماره سفارش {string} در سیستم ثبت شده باشد',
  aDailyBomWasRegisteredWith('orderNumber'),
);

Then(
  'آنالیز روزانه جدیدی با شماره ردیابی {string} در سیستم ثبت شده باشد',
  aDailyBomWasRegisteredWith('trackingNumber'),
);

Then(
  'آنالیز روزانه جدیدی با توضیحات {string} در سیستم ثبت شده باشد',
  aDailyBomWasRegisteredWith('description'),
);

// «ویرایش شماره سفارش با رقم فارسی» — its «و یک آنالیز روزانه ...» Given is defined above.

When(
  '{actor} شماره سفارش آن را به {string} تغییر می دهد',
  async (actor: Actor, orderNumber: string) => {
    const target = theLastRegisteredBom();
    await theOrderIsDefinedFor(orderNumber, target.miCode);
    return actor.attemptsTo(EditBom.using(target.orderNumber, { orderNumber }));
  },
);

Then(
  'آنالیز روزانه با شماره سفارش {string} در سیستم ثبت شده باشد',
  (orderNumber: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureBomIsStoredWith(theLastRegisteredBom(), { orderNumber }),
    ),
);

// قانون: کد MI وارد شده با رقم فارسی، همان کد MI با رقم انگلیسی است
// («... آنالیز روزانه جدید برای کد MI ... ثبت می کند» is the top-level scenario's When, above.)

Then('آنالیز روزانه جدیدی برای کد MI {string} ثبت شده باشد', (miCode: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureBomWasRegisteredFor(
      theStandardBomRegisteredWithMiCode(miCode),
      theAttempt<NewBomDetails>().orderNumber,
    ),
  ),
);

// قانون: آنالیز روزانه فقط برای سفارش تعریف شده و با یکی از کدهای MI همان سفارش ثبت می شود
// (issue #101)
//
// The plain «… ثبت می کند» registrations go through `/boms`' form, order number first; every
// «تلاش …» goes over HTTP, since what refuses it is the backend's order rule (400
// `bom-mi-code-required` / `bom-mi-code-not-in-order` / `bom-order-not-defined`), and its «پیغام
// خطای …» asserts that problem type. The order Givens («سفارش … با کد(های) MI … تعریف شده باشد»)
// are step-definitions/common.steps.ts's; «آنالیز روزانه جدیدی ثبت نشده باشد» is above.

/** A fresh attempt on `orderNumber`, remembered for the `Then`s that read it back. */
const anAttemptFor = (orderNumber: string): NewBomDetails => {
  const attempt: NewBomDetails = {
    standardBomId: '',
    miCode: '',
    orderNumber,
    trackingNumber: freshTrackingNumber(),
    components: [],
  };
  rememberAttempt<NewBomDetails>(attempt);
  return attempt;
};

When(
  '{actor} آنالیز روزانه جدیدی برای سفارش {string} بدون انتخاب کد MI ثبت می کند',
  (actor: Actor, orderNumber: string) =>
    actor.attemptsTo(
      RegisterBom.forOrderLeavingTheMiCodeAsPicked(anAttemptFor(orderNumber)),
    ),
);

// «ثبت آنالیز روزانه برای سفارشی که با رقم فارسی وارد شده»: the order number typed as given, the MI
// code left as the form picks it (the order has one).
When(
  '{actor} آنالیز روزانه جدیدی برای سفارش {string} ثبت می کند',
  (actor: Actor, orderNumber: string) =>
    actor.attemptsTo(
      RegisterBom.forOrderLeavingTheMiCodeAsPicked(anAttemptFor(orderNumber)),
    ),
);

// Also registring-standard-bom's «غیرفعال کردن آنالیز استاندارد مانع ثبت آنالیز روزانه جدید …»
// (issue #126), which no step logs نیکروش in for: the form's sign-in reads the credentials a login
// noted, hence the login unless they already are; the spotlight is put back on the actor afterwards,
// since provisioning a persona borrows یاشار.
When(
  '{actor} آنالیز روزانه جدیدی برای سفارش {string} با کد MI {string} ثبت می کند',
  async (actor: Actor, orderNumber: string, miCode: string) => {
    const standardBom = theStandardBomRegisteredWithMiCode(miCode);
    const details = freshBomDetailsFor(standardBom, [], { orderNumber });
    rememberAttempt<NewBomDetails>(details);
    await actor.attemptsTo(
      LogInAsPersonaUnlessLoggedIn(actor.name),
      RegisterBom.using(standardBom, details),
    );
    actorCalled(actor.name);
  },
);

Then(
  'آنالیز روزانه جدیدی برای سفارش {string} با کد MI {string} ثبت شده باشد',
  (orderNumber: string, miCode: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureNewBomWasRegisteredForOrder(
        theAttempt<NewBomDetails>().trackingNumber,
        orderNumber,
        miCode,
      ),
    ),
);

When(
  '{actor} تلاش می کند آنالیز روزانه جدیدی برای سفارش {string} بدون انتخاب کد MI ثبت کند',
  async (actor: Actor, orderNumber: string) => {
    theMiCodeErrorIsAbout('daily-bom-registration');
    // The composition is one of the order's — so only the missing choice can be refused.
    const order = await theOrderNumbered(orderNumber);
    return actor.attemptsTo(
      AttemptToRegisterBomForOrderViaApi(
        orderNumber,
        undefined,
        theStandardBomRegisteredWithMiCode(order.miCodes[0].miCode),
      ),
    );
  },
);

When(
  '{actor} تلاش می کند آنالیز روزانه جدیدی برای سفارش {string} با کد MI {string} ثبت کند',
  (actor: Actor, orderNumber: string, miCode: string) => {
    const standardBom = theStandardBomRegisteredWithMiCode(miCode);
    return actor.attemptsTo(
      AttemptToRegisterBomForOrderViaApi(orderNumber, miCode, standardBom),
    );
  },
);

// «پیغام خطای کد MI نشان داده شود» is shared with registring-standard-bom — see
// step-definitions/bom-registration/common.steps.ts.

Then('پیغام خطای کد MI خارج از سفارش نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheMiCodeIsNotOnTheOrder()),
);

Then('پیغام خطای سفارش تعریف نشده نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheOrderIsNotDefined()),
);

// قانون: در ویرایش آنالیز روزانه، کد MI فقط به کدی از همان محصول تغییر می کند که به سفارش آن تخصیص
// داده شده است
// قانون: در ویرایش آنالیز روزانه، شماره سفارش فقط به سفارش تعریف شده ای تغییر می کند که کد MI آن
// آنالیز را داشته باشد
//
// The plain changes go through the `/boms` edit form (the MI code chosen in its «کد MI», the order
// number typed, the reason in «دلیل ویرایش»); the «تلاش …» ones through `PATCH boms/:id`. "آن آنالیز
// روزانه" is the one the precondition registered. Its facts are read by the observer, so the
// actor's refused response survives for the «پیغام خطای …» that follows. «وضعیت آن آنالیز روزانه …
// باشد» is approving-bom's; «آن آنالیز روزانه شماره سفارش … را داشته باشد» is
// step-definitions/common.steps.ts's.

Given(
  'اینکه آنالیز استاندارد های زیر در سیستم ثبت شده باشند',
  (table: DataTable) =>
    performAsTheSystemAdmin(
      ...table
        .hashes()
        .map((row) =>
          RegisterStandardBomForProductUnlessRegistered(
            row['کد MI'],
            row['محصول'],
          ),
        ),
    ),
);

Given(
  'آنالیز روزانه ای برای سفارش {string} با کد MI {string} ثبت و توسط {actorName} تایید شده باشد',
  (orderNumber: string, miCode: string, approverName: string) =>
    dailyBomsAreRegisteredForOrder(1, orderNumber, miCode, approverName),
);

When(
  '{actor} کد MI آن آنالیز روزانه را با دلیل {string} به {string} تغییر می دهد',
  (actor: Actor, reason: string, miCode: string) =>
    actor.attemptsTo(
      EditBom.using(theLastRegisteredBom().orderNumber, { miCode }, reason),
    ),
);

When(
  '{actor} تلاش می کند کد MI آن آنالیز روزانه را با دلیل {string} به {string} تغییر دهد',
  (actor: Actor, reason: string, miCode: string) =>
    actor.attemptsTo(
      AttemptToChangeMiCodeOfDailyBom(theLastRegisteredBom(), miCode, reason),
    ),
);

When(
  '{actor} شماره سفارش آن آنالیز روزانه را با دلیل {string} به {string} تغییر می دهد',
  (actor: Actor, reason: string, orderNumber: string) =>
    actor.attemptsTo(
      EditBom.using(
        theLastRegisteredBom().orderNumber,
        { orderNumber },
        reason,
      ),
    ),
);

When(
  '{actor} تلاش می کند شماره سفارش آن آنالیز روزانه را با دلیل {string} به {string} تغییر دهد',
  (actor: Actor, reason: string, orderNumber: string) =>
    actor.attemptsTo(
      EditBom.viaApiUsing(theLastRegisteredBom().id, { orderNumber }, reason),
    ),
);

Then('آن آنالیز روزانه کد MI {string} را داشته باشد', (miCode: string) =>
  performAsTheSystemAdmin(
    EnsureDailyBomHasMiCode(theLastRegisteredBom(), miCode),
  ),
);

Then('آن آنالیز روزانه ویرایش نشده باشد', () =>
  performAsTheSystemAdmin(EnsureDailyBomIsAsRegistered(theLastRegisteredBom())),
);

// قانون: وزن یک متر هر مواد اولیه از وزن نمونه و طول نمونه حساب می شود (issue #143)
//
// The registrations go through the `/boms` form (active voice, and the rule is what the form's
// figures become); the `Then`s read the system over the API — see
// `screenplay/bom-registration/sample-length.ts`. «وزن مواد اولیه … جز … آن آنالیز روزانه … باشد»
// is daily-bom-edit-details.steps.ts's: every registration here brings its daily BOM into focus.
// «… آنالیز روزانه زیر را با طول نمونه … ثبت می کند:» is the preview rule's, above.

// Runs after the background, like the preview rule's standard BOM `Given` above: borrowing یاشار
// moves the spotlight, and the active `When` that follows names its actor. The Gherkin states no
// standard weights, and none of this rule's facts depend on them.
Given(
  'اینکه آنالیز استاندارد زیر در سیستم ثبت شده باشد:',
  (table: DataTable) => {
    const rows = table.hashes();
    return actorCalled('یاشار').attemptsTo(
      RegisterStandardBomWithStandardWeights(
        rows[0]['کد MI'],
        rows.map((row) => ({
          componentName: row['نام جز'],
          materialName: row['نام مواد اولیه'],
          standardWeightInGrams: freshWeightInGrams(),
        })),
      ),
    );
  },
);

Then(
  'آنالیز روزانه جدیدی با طول نمونه {string} سانتی متر و وزن مواد اولیه زیر ثبت شده باشد:',
  (sampleLength: string, table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheNewDailyBomWasRegisteredWith(
        theAttempt<NewBomDetails>().orderNumber,
        Number(sampleLength),
        weighedLinesFrom(table, 'وزن مواد اولیه'),
      ),
    ),
);

When(
  '{actor} آنالیز روزانه جدیدی برای کد MI {string} با طول نمونه {string} سانتی متر و وزن نمونه {string} برای مواد اولیه {string} جز {string} ثبت می کند',
  async (
    actor: Actor,
    miCode: string,
    sampleLength: string,
    sampleWeight: string,
    materialName: string,
    componentName: string,
  ) => {
    const standardBom = theStandardBomRegisteredWithMiCode(miCode);
    const details = freshBomDetailsFor(standardBom, [], {
      sampleLength: Number(sampleLength),
    });
    rememberAttempt<NewBomDetails>(details);
    await theOrderIsDefinedFor(details.orderNumber, standardBom.miCode);
    return actor.attemptsTo(
      RegisterDailyBomWithSample.using(
        standardBom,
        details,
        weightsOf(
          [{ componentName, materialName, weight: Number(sampleWeight) }],
          freshWeightInGrams,
        ),
      ),
    );
  },
);

// قانون: طول نمونه الزامی است و باید عدد صحیح بزرگ تر از صفر باشد
//
// «… اطلاعات آنالیز روزانه جدید برای کد MI … وارد میکند» (above) fills the form with a valid sample
// length; the «اما» step overwrites it and submits. The «اما» steps and the error are resampling-
// bom's too («نمونه گیری مجدد با طول نمونه نامعتبر»): the same dialog, field and submit, so they
// need no dispatch — resampling-bom.steps.ts's look-ahead leaves its form unsubmitted for them.

When('طول نمونه را خالی میگذارد', () =>
  actorInTheSpotlight().attemptsTo(SubmitTheBomFormWithSampleLength('')),
);

When('طول نمونه را صفر میگذارد', () =>
  actorInTheSpotlight().attemptsTo(SubmitTheBomFormWithSampleLength('0')),
);

When('طول نمونه را {string} میگذارد', (sampleLength: string) =>
  actorInTheSpotlight().attemptsTo(
    SubmitTheBomFormWithSampleLength(sampleLength),
  ),
);

Then('پیغام خطای طول نمونه نامعتبر نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureInvalidSampleLengthErrorShown()),
);

Given(
  'اینکه آنالیز روزانه ای برای کد MI {string} با طول نمونه {string} سانتی متر در سیستم ثبت شده باشد',
  (miCode: string, sampleLength: string) =>
    actorInTheSpotlight().attemptsTo(
      RegisterDailyBomWithSample.viaApiUsing(
        theStandardBomRegisteredWithMiCode(miCode),
        Number(sampleLength),
      ),
    ),
);

// «آنالیز روزانه ویرایش نشده باشد» is the access rule's, above.
When('{actor} طول نمونه آن را پاک می کند', (actor: Actor) =>
  actor.attemptsTo(AttemptToClearTheSampleLength()),
);

// قانون: در ویرایش آنالیز روزانه وزن یک متر مواد اولیه مستقیم تغییر می کند و اصلاح طول نمونه وزن یک
// متر همه مواد اولیه را به همان نسبت دوباره حساب می کند
//
// The edits go through the `/boms` edit form, whose weights are per-metre; a length change is
// rescaled by the form on screen. The `Then`s read `GET boms/:id`.

Given(
  'اینکه آنالیز روزانه ای برای کد MI {string} با طول نمونه {string} سانتی متر و وزن نمونه {string} برای مواد اولیه {string} جز {string} ثبت شده باشد',
  (
    miCode: string,
    sampleLength: string,
    sampleWeight: string,
    materialName: string,
    componentName: string,
  ) =>
    actorInTheSpotlight().attemptsTo(
      RegisterDailyBomWithSample.viaApiUsing(
        theStandardBomRegisteredWithMiCode(miCode),
        Number(sampleLength),
        weightsOf(
          [{ componentName, materialName, weight: Number(sampleWeight) }],
          freshWeightInGrams,
        ),
      ),
    ),
);

When(
  '{actor} وزن مواد اولیه {string} جز {string} آن آنالیز روزانه را با دلیل {string} به {string} تغییر می دهد',
  (
    actor: Actor,
    materialName: string,
    componentName: string,
    reason: string,
    weight: string,
  ) =>
    actor.attemptsTo(
      ChangeThatDailyBom.fromTheDailyBomList(
        [
          aWeightChange({
            componentName,
            materialName,
            weight: Number(weight),
          }),
        ],
        reason,
      ),
    ),
);

When(
  '{actor} طول نمونه آن آنالیز روزانه را با دلیل {string} به {string} سانتی متر تغییر می دهد',
  (actor: Actor, reason: string, sampleLength: string) =>
    actor.attemptsTo(ChangeTheSampleLengthOfThatDailyBom(sampleLength, reason)),
);

Then(
  'طول نمونه آن آنالیز روزانه {string} سانتی متر باشد',
  (sampleLength: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureSampleLengthOfThatDailyBomIs(Number(sampleLength)),
    ),
);

Then(
  'طول نمونه آن آنالیز روزانه {string} سانتی متر باقی بماند',
  (sampleLength: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureSampleLengthOfThatDailyBomIs(Number(sampleLength)),
    ),
);

// قانون: آنالیزهای روزانه ای که پیش از ثبت طول نمونه ثبت شده اند بدون تغییر می مانند و مثل قبل
// ویرایش می شوند
//
// The daily BOM from before comes from the test-only `POST testing/boms/legacy-daily-boms` (no
// length, the weights verbatim), on the background's standard BOM and as the actor it signed in;
// the carry-over re-applies the migrations. Its edit is the rule above's «… وزن مواد اولیه … آن
// آنالیز روزانه را با دلیل … به … تغییر می دهد».

/** The background's MI code — the only standard BOM these examples have. */
const MI_CODE_OF_THE_BACKGROUND = '0001';

Given(
  'اینکه پیش از امکان ثبت طول نمونه، آنالیز روزانه ای با شماره سفارش {string} و وزن مواد اولیه {string} جز {string} برابر {string} ثبت شده باشد',
  (
    orderNumber: string,
    materialName: string,
    componentName: string,
    weight: string,
  ) =>
    actorInTheSpotlight().attemptsTo(
      RegisterDailyBomFromBeforeTheSampleLength(
        theStandardBomRegisteredWithMiCode(MI_CODE_OF_THE_BACKGROUND),
        orderNumber,
        weightsOf(
          [{ componentName, materialName, weight: Number(weight) }],
          freshWeightInGrams,
        ),
      ),
    ),
);

When('امکان ثبت طول نمونه راه اندازی می شود', () =>
  actorInTheSpotlight().attemptsTo(SetUpTheSampleLength()),
);

Then(
  'وزن مواد اولیه {string} جز {string} آن آنالیز روزانه همچنان {string} باشد',
  (materialName: string, componentName: string, weight: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureMaterialWeightOfThatDailyBomIs({
        componentName,
        materialName,
        weight: Number(weight),
      }),
    ),
);

Then('طول نمونه ای برای آن آنالیز روزانه ثبت نشده باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureSampleLengthOfThatDailyBomIs(null)),
);

// ---------------------------------------------------------------------------------------------
// The pin (plan `2026-12-07-manufacturing-information.md`): a daily BOM is compared with its MI's
// current standard BOM at registration, or — when there is none — with the next one registered for
// the MI (late pinning), whatever its review status. Facts read `GET boms/:id`'s `standardBomId`
// and the pinned standard BOM over HTTP as an observer; the standard BOM registered in a `When` goes
// through `/standard-boms`' form. «… هیچ آنالیز استانداردی …», «آنالیز استاندارد جدیدی … ثبت شده
// باشد» and «وزن استاندارد … برابر … باشد» are step-definitions/common.steps.ts's.

/** What the page and the Gherkin call a daily BOM with no standard BOM. */
const NO_STANDARD_BOM = 'بدون آنالیز استاندارد';

const ensureUnpinned = (orderNumber: string, said: string) => {
  if (said !== NO_STANDARD_BOM) {
    throw new Error(
      `Only «${NO_STANDARD_BOM}» is a known state of a daily BOM, not «${said}».`,
    );
  }
  return performAsAnObserverOtherThanTheActor(
    EnsureDailyBomIsUnpinned({ orderNumber }),
  );
};

Then('آن آنالیز روزانه {string} باشد', (said: string) =>
  ensureUnpinned(theAttempt<NewBomDetails>().orderNumber, said),
);

Then('آنالیز روزانه {string} {string} باشد', ensureUnpinned);

Then(
  'آنالیز روزانه {string} با وزن استاندارد {string} مواد اولیه {string} جز {string} مقایسه شود',
  (
    orderNumber: string,
    weight: string,
    materialName: string,
    componentName: string,
  ) =>
    performAsAnObserverOtherThanTheActor(
      EnsureDailyBomIsComparedWith(
        { orderNumber },
        { componentName, materialName, weight: Number(weight) },
      ),
    ),
);

Then(
  'در پیش نمایش آن آنالیز روزانه به جای اختلاف وزن {string} نشان داده شود',
  (note: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsurePreviewSaysInsteadOfTheDifferences(note),
    ),
);

// Deleted over HTTP, then declared standard-less, so the daily BOM that follows waits unpinned.
Given(
  'آنالیز استاندارد {string} ثبت و سپس حذف شده باشد',
  async (miCode: string) => {
    await performAsTheSystemAdmin(
      RegisterMiUnlessRegistered({ miCode }),
      RegisterStandardBomForMi(miCode),
    );
    await performAsTheSystemAdmin(
      DeleteStandardBom.viaApiUsing(theLastRegisteredStandardBom().id),
    );
    declareTheMiHasNoStandardBom(miCode);
  },
);

Given(
  'وضعیت تایید آنالیز روزانه {string} {string} باشد',
  reviewDailyBomIntoStatusAsAPrecondition,
);

Then(
  'وضعیت تایید آنالیز روزانه {string} همچنان {string} باشد',
  (orderNumber: string, label: string) =>
    performAsAnObserverOtherThanTheActor(
      EnsureDailyBomApprovalStatusIs(orderNumber, label),
    ),
);

/** A minute first, so the new standard BOM is the newest registered on the frozen clock. */
const ONE_MINUTE = 60_000;

When(
  '{actor} آنالیز استاندارد جدیدی برای روش تولید {string} با وزن استاندارد مواد اولیه {string} جز {string} برابر {string} ثبت می کند',
  async (
    actor: Actor,
    miCode: string,
    materialName: string,
    _componentName: string,
    weight: string,
  ) => {
    await performAsTheSystemAdmin(LetTimePass(ONE_MINUTE));
    // No «… وارد سیستم شده باشد» precedes it: the browser login reads the persona's notes.
    await actor.attemptsTo(
      LogInAsPersonaUnlessLoggedIn(actor.name),
      RegisterStandardBom.using(miCode, { active: true }, [
        { materialName, weight: Number(weight) },
      ]),
    );
    actorCalled(actor.name);
  },
);
