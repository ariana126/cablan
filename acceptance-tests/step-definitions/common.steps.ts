import { BeforeStep, Given, When, Then, DataTable } from '@cucumber/cucumber';
import { Actor, actorCalled, actorInTheSpotlight } from '@serenity-js/core';
import {
  LogInAsPersona,
  realNameFor,
  RenewApiSession,
  renewTheSessionInTheSpotlight,
} from '../screenplay/common/personas';
import { currentDailyBomList } from '../screenplay/common/daily-bom-list-context';
import {
  approveDailyBomAsAPrecondition,
  rejectDailyBomAsAPrecondition,
  theDailyBomWithOrderNumber,
} from '../screenplay/bom-analyzing/daily-bom-approval';
import { LetItBeNow, LetTimePass } from '../screenplay/common/clock';
import { keepingTheSpotlight } from '../screenplay/common/spotlight';
import {
  EnsureDailyBomApprovalsShownInPanel,
  EnsureDailyBomsWithOrderNumbersShown,
  theProductInFocusOnTheDashboard,
} from '../screenplay/bom-analyzing/bom-dashboard-product-details';
import {
  EnsureDailyBomApprovalsShown,
  EnsureOnlyDailyBomsWithOrderNumbersShown,
} from '../screenplay/bom-reporting/bom-report-list';
import { EnsureAccessWasDenied } from '../screenplay/common/problem-detail';
import { EnsureRedirectedToLogIn } from '../screenplay/common/login';
import {
  EnsureAccessGranted,
  HasJustTriedToLogInThroughTheBrowser,
} from '../screenplay/authentication/logging-in';
import { EnsureListIsEmpty } from '../screenplay/common/data-table';
import { moveTheProformaAsAPrecondition } from '../screenplay/finance/proforma-status';
import {
  freshMaterialInComponent,
  freshProductDetails,
} from '../screenplay/bom-registration/product-details';
import { RegisterProductUnlessRegistered } from '../screenplay/bom-registration/register-product';
import {
  ensureCodeOfMaterialIs,
  ensureMaterialIsRegisteredWith,
  ensureTheMaterialsAreAsBefore,
  registerMaterialsAsAPrecondition,
} from '../screenplay/bom-registration/registered-materials';
import { currentMaterialStatementKind } from '../screenplay/common/material-statement-context';
import {
  performAsAnObserverOtherThanTheActor,
  performAsTheSystemAdmin,
} from '../screenplay/common/observer';
import {
  RegisterStandardBomForMi,
  RegisterStandardBomWithMiCodeUnlessRegistered,
} from '../screenplay/bom-registration/register-standard-bom';
import {
  EnsureMiStandardBomCount,
  MiSpec,
  namesFrom,
  RegisterMiUnlessRegistered,
} from '../screenplay/bom-registration/manufacturing-instruction';
import { declareTheMiHasNoStandardBom } from '../screenplay/bom-registration/manufacturing-instruction-records';
import {
  EnsureStandardWeightIs,
  RegisterStandardBomWeighing,
} from '../screenplay/bom-registration/mi-correction-effects';
import { DefineOrderUnlessDefined } from '../screenplay/planning/define-order';
import {
  dailyBomsAreRegisteredForOrder,
  EnsureDailyBomHasOrderNumber,
} from '../screenplay/bom-registration/daily-bom-order';
import {
  NewBomDetails,
  rememberAttempt as rememberBomAttempt,
  theAttempt as theBomAttempt,
  theLastRegisteredBom,
} from '../screenplay/bom-registration/bom-details';
import { AttemptToRegisterLeavingOrderNumberEmpty } from '../screenplay/bom-registration/register-bom';
import { EnsureOrderNumberErrorShown } from '../screenplay/bom-registration/bom-form';
import { AttemptToDefineLeavingOrderNumberEmpty } from '../screenplay/planning/define-order';
import { EnsureOrderNumberErrorShownInTheOrderForm } from '../screenplay/planning/order-facts';
import { theFormTheOrderNumberIsTypedInto } from '../screenplay/common/order-number-form-context';
import { theTrackingNumberLastTyped } from '../screenplay/common/tracking-number-error-context';
import { EnsureTrackingNumberErrorShown } from '../screenplay/bom-registration/bom-form';
import { EnsureToldTheTrackingNumberIsRequired } from '../screenplay/quality-control/qc-execution';
import {
  EnsureOrderListWasShown,
  ViewOrderList,
} from '../screenplay/planning/order-list';
import { UseAPhoneScreen } from '../screenplay/common/phone-screen';
import { EnsureTheQrScanButtonIsInView } from '../screenplay/common/qr-scan-button';
import { ResendTheSameSubmission } from '../screenplay/common/submission-resend';
import { performAsTheActor } from '../screenplay/quality-control/qc-records';

// Steps whose text is byte-identical across more than one feature area — defined once here
// to avoid an ambiguous match. Two Given definitions exist for the same "actor has logged in"
// precondition because Persian's Given keyword is "با در نظر گرفتن " (note: NOT "...اینکه") —
// "اینکه" ("that") is part of the step TEXT, not the keyword. A standalone Given line therefore
// carries "اینکه" in its matched text, while the same sentence used as an "و" (And) continuation
// of a preceding Given does not, since "و" strips only itself.

/**
 * Logging in as a non-admin persona borrows یاشار's own actor object internally
 * (`screenplay/common/personas.ts`'s `ProvisionPersonaIfNeeded`) to register the account first,
 * which moves Serenity's spotlight to یاشار. Re-affirming it here — after the login itself has
 * completed — is what makes `actorInTheSpotlight()` reliable in every step that follows, since a
 * bare `Then` (no `{actor}`/`{pronoun}` of its own) is exactly how most of this scenario's
 * assertions are written.
 */
const logInAsPersonaAndKeepTheSpotlight = async (
  actor: Actor,
): Promise<void> => {
  await actor.attemptsTo(LogInAsPersona(actor.name));
  actorCalled(actor.name);
};

/**
 * The same sentence, with no «اینکه», is also logging-in.feature's outcome «انتظار می رود سینا وارد
 * سیستم شده باشد» — Cucumber matches by text alone, so one definition serves both. It is an outcome
 * exactly when this actor has just tried to log in through the `/login` page in this scenario
 * (`HasJustTriedToLogInThroughTheBrowser`, read off the actor's own per-scenario notepad): then it
 * checks access was granted; otherwise it makes the precondition true.
 */
const isLoggedIn = async (actor: Actor): Promise<void> => {
  if (await actor.answer(HasJustTriedToLogInThroughTheBrowser())) {
    return actor.attemptsTo(EnsureAccessGranted());
  }
  return logInAsPersonaAndKeepTheSpotlight(actor);
};

Given('{actor} وارد سیستم شده باشد', isLoggedIn);

// Shared by bom-analyzing, audit-logging and both bom-reporting report features: whichever list
// page a scenario is currently on, this just checks it renders no data rows — see
// `screenplay/common/data-table.ts#EnsureListIsEmpty`'s own comment for why that check needs no
// per-feature dispatch of its own.
Then('فهرست خالی نمایش داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureListIsEmpty()),
);

Given('اینکه {actor} وارد سیستم شده باشد', logInAsPersonaAndKeepTheSpotlight);

// The scan button always within reach: recording-qc-execution's rule (issue #160) and
// daily-pm-schedule's twin (issue #161) say both sentences alike.
// «… با گوشی …» logs the persona in and puts their browser on a phone-sized screen
// (`common/phone-screen.ts`), which every browser step after it keeps.
Given('{actor} با گوشی وارد سیستم شده باشد', async (actor: Actor) => {
  await logInAsPersonaAndKeepTheSpotlight(actor);
  await actor.attemptsTo(UseAPhoneScreen());
});

// Page-agnostic: whichever page the actor just scrolled has exactly one «اسکن QR تجهیز» button, so
// no dispatch is needed — the check finds that one button on the page shown.
Then('دکمه اسکن QR تجهیز در دید او باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheQrScanButtonIsInView()),
);

// Resending a submission whose answer never arrived: a QC one (recording-qc-execution, issue #132)
// or a PM one (recording-maintenance-execution, issue #161) — whichever the actor sent last, as
// their notepad records it (`common/last-submission.ts`). Logged in afresh first, as every
// actor-performed QC step is (`qc-records.ts#performAsTheActor`).
When('{actor} همان ثبت را دوباره می فرستد', (actor: Actor) =>
  performAsTheActor(actor, ResendTheSameSubmission.viaApi()),
);

Then('پیغام خطای عدم دسترسی نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureAccessWasDenied()),
);

// Shared by bom-analyzing and bom-reporting: an anonymous, unauthenticated visitor is
// turned away from a report/dashboard/export and asked to log in.
Then('از او خواسته شود وارد سیستم شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureRedirectedToLogIn()),
);

/**
 * The very first line of registring-standard-bom.feature's background, running before either
 * background line that names an actor — so there's nobody in the spotlight yet to act as. یاشار
 * (the one persona the backend seeds on startup — `screenplay/common/personas.ts`) does the
 * registering instead, the same way `personas.ts#ProvisionPersonaIfNeeded` already borrows یاشار's
 * own actor object for test-data setup that has to happen before the scenario's real actor is known.
 *
 * Idempotent within a scenario — registring-standard-bom.feature's Persian-digit examples repeat
 * the background line, and product names are unique (`RegisterProductUnlessRegistered`).
 */
Given('اینکه محصول {string} در سیستم ثبت شده باشد', (productName: string) =>
  actorCalled('یاشار').attemptsTo(
    LogInAsPersona('یاشار'),
    RegisterProductUnlessRegistered(freshProductDetails({ name: productName })),
  ),
);

// "... توسط مصطفی تایید شده باشد" — the approval precondition approving-bom, bom-dashboard,
// reporting-bom and exporting-bom all state. Two definitions for one sentence, for the
// "اینکه"-or-not reason given at the top of this file: approving-bom and bom-dashboard open a
// `Given` with it, the two bom-reporting backgrounds continue one with "و". The approver acts
// behind the scenes, so `{actorName}`: whoever was in the spotlight stays there.
const approvedBy = (orderNumber: string, approverName: string) =>
  approveDailyBomAsAPrecondition(
    theDailyBomWithOrderNumber(orderNumber),
    approverName,
  );

Given(
  'اینکه آنالیز روزانه با شماره سفارش {string} توسط {actorName} تایید شده باشد',
  approvedBy,
);

Given(
  'آنالیز روزانه با شماره سفارش {string} توسط {actorName} تایید شده باشد',
  approvedBy,
);

// "... توسط مصطفی با دلیل «...» عدم تایید شده باشد" — the rejection counterpart, stated by
// approving-bom, reporting-bom and exporting-bom (opening a `Given`, so with "اینکه") and by
// bom-dashboard (continuing one with "و", so without).
const rejectedBy = (
  orderNumber: string,
  reviewerName: string,
  reason: string,
) =>
  rejectDailyBomAsAPrecondition(
    theDailyBomWithOrderNumber(orderNumber),
    reviewerName,
    reason,
  );

Given(
  'اینکه آنالیز روزانه با شماره سفارش {string} توسط {actorName} با دلیل {string} عدم تایید شده باشد',
  rejectedBy,
);

Given(
  'آنالیز روزانه با شماره سفارش {string} توسط {actorName} با دلیل {string} عدم تایید شده باشد',
  rejectedBy,
);

// «اکنون «1403/06/15» ساعت «10:00» باشد» — stated by daily-bom-edit-details, approving-bom and
// viewing-audit-log before an edit whose heading names the minute. A Jalali date and an Asia/Tehran
// wall-clock time, frozen on the system's clock (and the suite's mirror of it) — see
// `screenplay/common/clock.ts#LetItBeNow`. The clock answers anyone, so whoever does it is borrowed
// without moving the spotlight. A jump forward expires every API session issued before it, so —
// like `letItBeToday` — the sessions of whoever the scenario follows (the spotlight) and of یاشار
// (the clock's owner, who reads the audit log and the lists afterwards) are renewed; either may
// have never logged in, which `RenewApiSession` tolerates.
const letItBeNow = async (date: string, time: string): Promise<void> => {
  await keepingTheSpotlight(() =>
    actorCalled('یاشار').attemptsTo(LetItBeNow(date, time)),
  );
  await renewTheSessionInTheSpotlight();
  await keepingTheSpotlight(() =>
    actorCalled('یاشار').attemptsTo(RenewApiSession()),
  );
};

Given('اکنون {string} ساعت {string} باشد', letItBeNow);

// The same, opening a `Given` — recording-maintenance-execution's «با در نظر گرفتن اینکه اکنون
// «1405/07/01» ساعت «10:30» باشد», stated before anyone logs in.
Given('اینکه اکنون {string} ساعت {string} باشد', letItBeNow);

// The material facts importing-materials and viewing-audit-log's bulk-import rules both state, read
// over the API by an observer so the acting actor's last response survives for a «پیغام خطای …»
// that follows (`registered-materials.ts`). The materials are noted by the step that imports,
// confirms or reverts.
Then('هیچ تغییری در مواد اولیه سیستم اعمال نشده باشد', () =>
  ensureTheMaterialsAreAsBefore('the change'),
);

Then('کد مواد اولیه {string} {string} باشد', (name: string, code: string) =>
  ensureCodeOfMaterialIs(name, code),
);

// An outcome in importing-materials («انتظار می رود مواد اولیه "آلومینیوم" با کد "A-1" …»), a
// precondition in viewing-audit-log («و مواد اولیه "روی" با کد "M-101" …», one «<تغییر بعدی>») —
// `material-statement-context.ts`, set by each feature's background.
Given(
  'مواد اولیه {string} با کد {string} در سیستم ثبت شده باشد',
  (name: string, code: string) =>
    currentMaterialStatementKind() === 'outcome'
      ? ensureMaterialIsRegisteredWith(name, code)
      : registerMaterialsAsAPrecondition([{ name, code }]),
);

// The edit-then-approve preconditions approving-bom and viewing-audit-log state — once one shared
// sentence, «… وزن مواد اولیه … آن را به … تغییر داده و سپس آن را تایید کرده باشد» — now say «از
// داشبورد» and differ (one names a reason, one doesn't), so each lives with its own feature:
// approving-bom.steps.ts and viewing-audit-log.steps.ts.

const splitValues = (csv: string): string[] =>
  csv.split(',').map((value) => value.trim());

// The two `Then`s below read the same sentence off two different pages: the daily-BOM report list
// in reporting-bom.feature, a product's panel on the dashboard in bom-dashboard.feature. They
// dispatch on whichever of those two backgrounds last ran — `daily-bom-list-context.ts`.

Then(
  'فقط آنالیز های روزانه با شماره سفارش {string} نمایش داده شود',
  (orderNumbersCsv: string) =>
    actorInTheSpotlight().attemptsTo(
      currentDailyBomList() === 'dashboard'
        ? EnsureDailyBomsWithOrderNumbersShown(
            theProductInFocusOnTheDashboard(),
            splitValues(orderNumbersCsv),
          )
        : EnsureOnlyDailyBomsWithOrderNumbersShown(orderNumbersCsv),
    ),
);

// The reviewer column names a persona the way the business does; the page shows the name the
// backend stores, which differs only for یاشار (`personas.ts#realNameFor`). "-" is no reviewer.
Then(
  'وضعیت تایید آنالیز های روزانه به صورت زیر نمایش داده شود',
  (table: DataTable) => {
    const expected = table.hashes().map((row) => ({
      orderNumber: row['شماره سفارش'],
      approvalStatus: row['وضعیت تایید'],
      reviewedBy:
        row['تایید/رد کننده'] === '-'
          ? '-'
          : realNameFor(row['تایید/رد کننده']),
    }));
    return actorInTheSpotlight().attemptsTo(
      currentDailyBomList() === 'dashboard'
        ? EnsureDailyBomApprovalsShownInPanel(
            theProductInFocusOnTheDashboard(),
            expected,
          )
        : EnsureDailyBomApprovalsShown(expected),
    );
  },
);

// Issue #101 — orders. Stated by registring-order (planning), registring-bom and
// registring-standard-bom, as a `Given` («اینکه …») and as a «و» continuation. A precondition: the
// System Admin makes sure each MI code's standard BOM is registered, then defines the order or
// assigns the codes it lacks (`planning/define-order.ts#DefineOrderUnlessDefined`) — so a
// Background line and a later step naming the same order can both hold. The spotlight stays put.

const orderIsDefinedWith = (orderNumber: string, miCodes: string[]) =>
  performAsTheSystemAdmin(
    ...miCodes.map((miCode) =>
      RegisterStandardBomWithMiCodeUnlessRegistered(miCode),
    ),
    DefineOrderUnlessDefined(orderNumber, miCodes),
  );

// Cucumber checks each definition's arity against its parameters, hence one wrapper per form.
const orderIsDefinedWithOneCode = (orderNumber: string, miCode: string) =>
  orderIsDefinedWith(orderNumber, [miCode]);

const orderIsDefinedWithTwoCodes = (
  orderNumber: string,
  first: string,
  second: string,
) => orderIsDefinedWith(orderNumber, [first, second]);

Given(
  'اینکه سفارش {string} با کد MI {string} تعریف شده باشد',
  orderIsDefinedWithOneCode,
);

Given(
  'سفارش {string} با کد MI {string} تعریف شده باشد',
  orderIsDefinedWithOneCode,
);

Given(
  'اینکه سفارش {string} با کدهای MI {string} و {string} تعریف شده باشد',
  orderIsDefinedWithTwoCodes,
);

Given(
  'سفارش {string} با کدهای MI {string} و {string} تعریف شده باشد',
  orderIsDefinedWithTwoCodes,
);

// «(اینکه) آنالیز روزانه ای برای سفارش … با کد MI … ثبت شده باشد» — registring-order and
// registring-bom. One daily BOM, registered by the System Admin on the order (defined or extended
// first), becomes "آن آنالیز روزانه".
const aDailyBomIsRegisteredForOrder = (orderNumber: string, miCode: string) =>
  dailyBomsAreRegisteredForOrder(1, orderNumber, miCode);

Given(
  'اینکه آنالیز روزانه ای برای سفارش {string} با کد MI {string} ثبت شده باشد',
  aDailyBomIsRegisteredForOrder,
);

Given(
  'آنالیز روزانه ای برای سفارش {string} با کد MI {string} ثبت شده باشد',
  aDailyBomIsRegisteredForOrder,
);

// «اما شماره سفارش را خالی میگذارد» / «پیغام خطای شماره سفارش نشان داده شود» — the daily-BOM form
// in registring-bom, the order form in registring-order: both through the browser, dispatched on
// `common/order-number-form-context.ts`, which each «… وارد میکند» step sets.

When('شماره سفارش را خالی میگذارد', () => {
  if (theFormTheOrderNumberIsTypedInto() === 'order') {
    return actorInTheSpotlight().attemptsTo(
      AttemptToDefineLeavingOrderNumberEmpty(),
    );
  }
  rememberBomAttempt<NewBomDetails>({
    ...theBomAttempt<NewBomDetails>(),
    orderNumber: '',
  });
  return actorInTheSpotlight().attemptsTo(
    AttemptToRegisterLeavingOrderNumberEmpty(),
  );
});

Then('پیغام خطای شماره سفارش نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    theFormTheOrderNumberIsTypedInto() === 'order'
      ? EnsureOrderNumberErrorShownInTheOrderForm()
      : EnsureOrderNumberErrorShown(),
  ),
);

// «آن آنالیز روزانه شماره سفارش … را داشته باشد» — after registring-bom's order-number edit and
// registring-order's System Admin renumbering. Read by the observer.
Then(
  'آن آنالیز روزانه شماره سفارش {string} را داشته باشد',
  (orderNumber: string) =>
    performAsAnObserverOtherThanTheActor(
      EnsureDailyBomHasOrderNumber(theLastRegisteredBom(), orderNumber),
    ),
);

// «پیغام خطای شماره ردیابی نشان داده شود» — the daily-BOM form's field error in registring-bom, the
// 400 on `trackingNumber` of a QC record attempted over the API in recording-qc-execution (issue
// #119) and of a submission of several QC activities (issue #132). Dispatched on
// `common/tracking-number-error-context.ts`, which each owning step sets.
Then('پیغام خطای شماره ردیابی نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    theTrackingNumberLastTyped() === 'daily-bom-form'
      ? EnsureTrackingNumberErrorShown()
      : EnsureToldTheTrackingNumberIsRequired(),
  ),
);

// Who sees the list of orders (issue #130) — registring-order's «تلاش بازرس کنترل کیفیت برای
// مشاهده سفارشات» and role-based-home-page's «تغییر نقش کاربر بدون ورود دوباره …» rule, two areas
// saying the same sentence. The rule is the backend's, so both go over HTTP with the session the
// actor already holds (`planning/order-list.ts`) — the home rule is precisely that a role change
// reaches a session issued before it. «پیغام خطای عدم دسترسی نشان داده شود» is above.
When('{actor} تلاش می کند لیست سفارشات را مشاهده کند', (actor: Actor) =>
  actor.attemptsTo(ViewOrderList.viaApi()),
);

When('{actor} لیست سفارشات را مشاهده می کند', (actor: Actor) =>
  actor.attemptsTo(ViewOrderList.viaApi()),
);

Then('لیست سفارشات به او نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureOrderListWasShown()),
);

// ---------------------------------------------------------------------------------------------
// The MI («روش تولید») and its standard BOMs as preconditions — stated alike by registring-mi and
// the features re-targeted at it (registring-product, -standard-bom, -bom, -material, -component,
// registring-order, bom-dashboard, resampling-bom, the reports and exports, viewing-audit-log). Made
// true by the system admin over HTTP, idempotently (`manufacturing-instruction.ts#ensureTheMi`), so
// a Background and a Given repeating it can both state it. Several also read as outcomes after
// «انتظار می رود» — told apart by the keyword (`BeforeStep`, `pickleStep.type`).

let theStepStatesAnOutcome = false;

BeforeStep(({ pickleStep }) => {
  theStepStatesAnOutcome = String(pickleStep.type) === 'Outcome';
});

const miIsRegistered = (spec: MiSpec) =>
  performAsTheSystemAdmin(RegisterMiUnlessRegistered(spec));

const component = (name: string, ...materials: string[]) => ({
  name,
  materials,
});

/** A component a step names without its material: a fresh one. */
const componentOfAFreshMaterial = (name: string) =>
  component(name, freshMaterialInComponent().name);

Given(
  '(اینکه )روش تولید {string} برای محصول {string} با جز {string} از مواد اولیه {string} ثبت شده باشد',
  (
    miCode: string,
    productName: string,
    componentName: string,
    material: string,
  ) =>
    miIsRegistered({
      miCode,
      productName,
      recipe: [component(componentName, material)],
    }),
);

Given(
  '(اینکه )روش تولید {string} برای محصول {string} با جز {string} از مواد اولیه {string} و {string} ثبت شده باشد',
  (
    miCode: string,
    productName: string,
    componentName: string,
    first: string,
    second: string,
  ) =>
    miIsRegistered({
      miCode,
      productName,
      recipe: [component(componentName, first, second)],
    }),
);

Given(
  '(اینکه )روش تولید {string} برای محصول {string} با جز {string} از مواد اولیه {string} و {string} و جز {string} از مواد اولیه {string} ثبت شده باشد',
  (
    miCode: string,
    productName: string,
    firstComponent: string,
    first: string,
    second: string,
    secondComponent: string,
    third: string,
  ) =>
    miIsRegistered({
      miCode,
      productName,
      recipe: [
        component(firstComponent, first, second),
        component(secondComponent, third),
      ],
    }),
);

Given(
  '(اینکه )روش تولید {string} برای محصول {string} با جز {string} از مواد اولیه {string} و جز {string} از مواد اولیه {string} ثبت شده باشد',
  (
    miCode: string,
    productName: string,
    firstComponent: string,
    firstMaterial: string,
    secondComponent: string,
    secondMaterial: string,
  ) =>
    miIsRegistered({
      miCode,
      productName,
      recipe: [
        component(firstComponent, firstMaterial),
        component(secondComponent, secondMaterial),
      ],
    }),
);

Given(
  '(اینکه )روش تولید {string} با متراژ استاندارد {string} برای محصول {string} ثبت شده باشد',
  (miCode: string, standardLength: string, productName: string) =>
    miIsRegistered({
      miCode,
      productName,
      standardLength: Number(standardLength),
    }),
);

Given(
  'اینکه روش تولید {string} با متراژ استاندارد {string} برای محصول {string} با جز {string} از مواد اولیه {string} ثبت شده باشد',
  (
    miCode: string,
    standardLength: string,
    productName: string,
    componentName: string,
    material: string,
  ) =>
    miIsRegistered({
      miCode,
      productName,
      standardLength: Number(standardLength),
      recipe: [component(componentName, material)],
    }),
);

Given(
  '(اینکه )روش تولید {string} با ترتیب اجزای {string} (در سیستم )ثبت شده باشد',
  (miCode: string, order: string) =>
    miIsRegistered({
      miCode,
      recipe: namesFrom(order).map(componentOfAFreshMaterial),
    }),
);

Given(
  'اینکه روش تولید {string} با ترتیب اجزای {string} از مواد اولیه {string}، {string} از مواد اولیه {string} و {string} از مواد اولیه {string} ثبت شده باشد',
  (
    miCode: string,
    first: string,
    firstMaterial: string,
    second: string,
    secondMaterial: string,
    third: string,
    thirdMaterial: string,
  ) =>
    miIsRegistered({
      miCode,
      recipe: [
        component(first, firstMaterial),
        component(second, secondMaterial),
        component(third, thirdMaterial),
      ],
    }),
);

Given(
  'اینکه روش تولید {string} با متراژ استاندارد {string} و ترتیب اجزای {string} از مواد اولیه {string}، {string} از مواد اولیه {string} و {string} از مواد اولیه {string} برای محصول {string} ثبت شده باشد',
  (
    miCode: string,
    standardLength: string,
    first: string,
    firstMaterial: string,
    second: string,
    secondMaterial: string,
    third: string,
    thirdMaterial: string,
    productName: string,
  ) =>
    miIsRegistered({
      miCode,
      productName,
      standardLength: Number(standardLength),
      recipe: [
        component(first, firstMaterial),
        component(second, secondMaterial),
        component(third, thirdMaterial),
      ],
    }),
);

Given(
  '(اینکه )روش تولیدی با کد MI {string} برای محصول {string} در سیستم ثبت شده باشد',
  (miCode: string, productName: string) =>
    miIsRegistered({ miCode, productName }),
);

// A precondition after a `Given`: the MI made true and declared to have none, so no later
// precondition registers one for it (`manufacturing-instruction-records.ts`'s declaration; a daily
// BOM registered on it then waits, unpinned). An outcome after «انتظار می رود».
Then(
  'برای روش تولید {string} هیچ آنالیز استانداردی ثبت نشده باشد',
  async (miCode: string) => {
    if (theStepStatesAnOutcome) {
      return performAsAnObserverOtherThanTheActor(
        EnsureMiStandardBomCount(miCode, 0),
      );
    }
    await miIsRegistered({ miCode });
    declareTheMiHasNoStandardBom(miCode);
    return performAsTheSystemAdmin(EnsureMiStandardBomCount(miCode, 0));
  },
);

// «آنالیز استاندارد «X»» is the current standard BOM of the MI with code X.
Given('(اینکه )آنالیز استاندارد {string} ثبت شده باشد', (miCode: string) =>
  performAsTheSystemAdmin(
    RegisterMiUnlessRegistered({ miCode }),
    RegisterStandardBomWithMiCodeUnlessRegistered(miCode),
  ),
);

Given(
  '(اینکه )آنالیز استاندارد {string} با وزن استاندارد مواد اولیه {string} جز {string} برابر {string} ثبت شده باشد',
  (
    miCode: string,
    materialName: string,
    componentName: string,
    weight: string,
  ) =>
    performAsTheSystemAdmin(
      RegisterStandardBomWeighing(miCode, {
        componentName,
        materialName,
        weight: Number(weight),
      }),
    ),
);

/** A minute between standard BOMs, so «جاری» — the newest registered — is decided by the clock. */
const ONE_MINUTE = 60_000;

Given(
  '(اینکه )آنالیز استاندارد جدیدی برای روش تولید {string} با وزن استاندارد مواد اولیه {string} جز {string} برابر {string} ثبت شده باشد',
  (
    miCode: string,
    materialName: string,
    componentName: string,
    weight: string,
  ) =>
    performAsTheSystemAdmin(
      RegisterMiUnlessRegistered({
        miCode,
        recipe: [component(componentName, materialName)],
      }),
      LetTimePass(ONE_MINUTE),
      RegisterStandardBomForMi(miCode, {}, [
        { componentName, materialName, weight: Number(weight) },
      ]),
    ),
);

// A precondition after a `Given` (the MI's current standard BOM weighing the line so, a newer one
// registered if it weighs it otherwise); an outcome after «انتظار می رود».
Then(
  'وزن استاندارد مواد اولیه {string} جز {string} آنالیز استاندارد {string} برابر {string} باشد',
  (
    materialName: string,
    componentName: string,
    miCode: string,
    weight: string,
  ) => {
    const line = { componentName, materialName, weight: Number(weight) };
    return theStepStatesAnOutcome
      ? performAsAnObserverOtherThanTheActor(
          EnsureStandardWeightIs(miCode, line),
        )
      : performAsTheSystemAdmin(RegisterStandardBomWeighing(miCode, line));
  },
);

// A pro-forma approved by a named persona over the API, on the frozen clock: proforma-status's
// history rule and viewing-audit-log's pro-forma rule both state it. In the second the move is
// watched in the audit log (`common/proforma-audit-context.ts`): it waits for the entry.
Given(
  '{actorName} پیش‌فاکتور {string} را با تاریخ تأیید {string} تأیید کرده باشد',
  (personaName: string, number: string, approvalDate: string) =>
    moveTheProformaAsAPrecondition(personaName, number, 'approve', {
      approvalDate,
    }),
);
