import { Before, DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { theFinancePageOpened } from '../../screenplay/common/finance-page-context';
import { proformaMovesAre } from '../../screenplay/common/proforma-audit-context';
import { EnsureTheInvoiceHistoryIs } from '../../screenplay/finance/invoices-without-proforma';
import { EnsureTheReceiptHistoryIs } from '../../screenplay/finance/receipt-triage';
import { EnsureTheAccountHistoryIs } from '../../screenplay/finance/receipts-and-credit';
import { forgetTheSalesDocuments } from '../../screenplay/finance/sales-documents';
import {
  EnsureTheProformaListIs,
  EnsureTheProformasShownAre,
  ViewTheProformaList,
} from '../../screenplay/finance/proforma-list';
import {
  attemptToMoveTheProforma,
  detailsOfAnAttempt,
  EnsureTheHistoryIs,
  EnsureTheHistoryOfTheProformaHas,
  EnsureTheMovesOfferedAre,
  EnsureTheWarningsAre,
  ensureTheProformaHasNotMoved,
  ensureTheProformaStatusIs,
  forgetThatProforma,
  moveTheProformaAsAPrecondition,
  moveTheProformaOnItsPage,
  proformaMoveNamed,
  ProformaMove,
  seeTheProformaAsAPrecondition,
  startTheMoveOnItsPage,
  thatProforma,
  viewTheProforma,
} from '../../screenplay/finance/proforma-status';
import { EnsureProblemDetail } from '../../screenplay/common/problem-detail';

// finance/proforma-status.feature (finance area 1). Reused from elsewhere: the background
// («تاریخ شروع مالی …», «پیش‌فاکتورهای زیر در نوسا ثبت شده باشند», «… لیست پیش‌فاکتورها را مشاهده
// می کند» — finance/viewing-proformas.steps.ts), «امروز … باشد»
// (maintenance-management/common.steps.ts), «اکنون … ساعت … باشد», «… وارد سیستم شده باشد»,
// «پیغام خطای عدم دسترسی نشان داده شود» and «{persona} پیش‌فاکتور … را با تاریخ تأیید … تأیید کرده
// باشد», which viewing-audit-log states too (step-definitions/common.steps.ts).

Before(() => {
  forgetThatProforma();
  forgetTheSalesDocuments();
  proformaMovesAre('unwatched');
});

/** The Gherkin's «-» for none, else a «، »- or «, »-separated list. */
const listFrom = (text: string, separator: RegExp): string[] =>
  text.trim() === '-'
    ? []
    : text
        .split(separator)
        .map((item) => item.trim())
        .filter((item) => item !== '');

// Preconditions — over the API, as یاشار where the Gherkin names nobody (a finance role).

const hasNotMoved = (number: string) => ensureTheProformaHasNotMoved(number);
Given('(اینکه )پیش‌فاکتور {string} تغییر وضعیتی نداشته باشد', hasNotMoved);

const approved = (number: string, approvalDate: string) =>
  moveTheProformaAsAPrecondition('یاشار', number, 'approve', { approvalDate });
Given('پیش‌فاکتور {string} با تاریخ تأیید {string} تأیید شده باشد', approved);
Given(
  'اینکه پیش‌فاکتور {string} با تاریخ تأیید {string} تأیید شده باشد',
  approved,
);

const voided = (number: string, reason: string) =>
  moveTheProformaAsAPrecondition('یاشار', number, 'void', { reason });
Given('پیش‌فاکتور {string} با دلیل {string} باطل شده باشد', voided);
Given('اینکه پیش‌فاکتور {string} با دلیل {string} باطل شده باشد', voided);

const approvedThen =
  (move: ProformaMove) =>
  async (number: string, approvalDate: string, reason: string) => {
    await moveTheProformaAsAPrecondition('یاشار', number, 'approve', {
      approvalDate,
    });
    await moveTheProformaAsAPrecondition('یاشار', number, move, { reason });
  };
Given(
  'پیش‌فاکتور {string} با تاریخ تأیید {string} تأیید و سپس با دلیل {string} باطل شده باشد',
  approvedThen('void'),
);
Given(
  'پیش‌فاکتور {string} با تاریخ تأیید {string} تأیید و سپس با دلیل {string} مختومه شده باشد',
  approvedThen('close'),
);
Given(
  'اینکه پیش‌فاکتور {string} با تاریخ تأیید {string} تأیید و سپس با دلیل {string} مختومه شده باشد',
  approvedThen('close'),
);

// «آن» is the pro-forma the scenario's earlier precondition named; the persona acts behind the
// scenes ({actorName}: the spotlight stays where it was).
Given(
  '{actorName} آن را با دلیل {string} به در انتظار تأیید برگردانده باشد',
  (personaName: string, reason: string) =>
    moveTheProformaAsAPrecondition(personaName, thatProforma(), 'step-back', {
      reason,
    }),
);

// The concurrency rule: both read the pro-forma and note the status they saw; a later «تلاش …» of
// theirs sends that status as `expectedStatus`.
Given(
  '{actorName} و {actorName} هر دو پیش‌فاکتور {string} را {word} دیده باشند',
  (first: string, second: string, number: string, statusLabel: string) =>
    seeTheProformaAsAPrecondition([first, second], number, statusLabel),
);
Given(
  '(اینکه ){actorName} و {actorName} هر دو پیش‌فاکتور {string} را دیده باشند',
  (first: string, second: string, number: string) =>
    seeTheProformaAsAPrecondition([first, second], number),
);

// Its twin «… باطل کرده باشد» is viewing-audit-log's (audit-logging/viewing-audit-log.steps.ts).
Given(
  '(اینکه ){actorName} پیش‌فاکتور {string} را با دلیل {string} مختومه کرده باشد',
  (personaName: string, number: string, reason: string) =>
    moveTheProformaAsAPrecondition(personaName, number, 'close', { reason }),
);

// Plain moves — through the pro-forma's page.

When(
  '{actor} پیش‌فاکتور {string} را بدون تعیین تاریخ تأیید می کند',
  (actor: Actor, number: string) =>
    moveTheProformaOnItsPage(actor, number, 'approve'),
);

When(
  '{actor} پیش‌فاکتور {string} را با تاریخ تأیید {string} تأیید می کند',
  (actor: Actor, number: string, approvalDate: string) =>
    moveTheProformaOnItsPage(actor, number, 'approve', { approvalDate }),
);

const withAReason =
  (move: ProformaMove) => (actor: Actor, number: string, reason: string) =>
    moveTheProformaOnItsPage(actor, number, move, { reason });
When(
  '{actor} پیش‌فاکتور {string} را با دلیل {string} باطل می کند',
  withAReason('void'),
);
When(
  '{actor} پیش‌فاکتور {string} را با دلیل {string} به در انتظار تأیید برمی گرداند',
  withAReason('step-back'),
);
When(
  '{actor} پیش‌فاکتور {string} را با دلیل {string} مختومه می کند',
  withAReason('close'),
);
When(
  '{actor} پیش‌فاکتور {string} را با دلیل {string} بازگشایی می کند',
  withAReason('reopen'),
);

When(
  '{actor} ابطال پیش‌فاکتور {string} را آغاز می کند',
  (actor: Actor, number: string) =>
    startTheMoveOnItsPage(actor, number, 'void'),
);

// Said as an outcome: the way back is open again.
Then(
  '{actor} بتواند پیش‌فاکتور {string} را با دلیل {string} بازگشایی کند',
  withAReason('reopen'),
);

// «تلاش …» — over the API; the step requires a refusal, «پیغام خطای …» says which.

When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را با تاریخ تأیید {string} تأیید کند',
  (actor: Actor, number: string, approvalDate: string) =>
    attemptToMoveTheProforma(actor, number, 'approve', { approvalDate }),
);

When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را بدون تعیین تاریخ تأیید کند',
  (actor: Actor, number: string) =>
    attemptToMoveTheProforma(actor, number, 'approve'),
);

When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را بدون دلیل باطل کند',
  (actor: Actor, number: string) =>
    attemptToMoveTheProforma(actor, number, 'void'),
);

When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را با دلیل {string} باطل کند',
  (actor: Actor, number: string, reason: string) =>
    attemptToMoveTheProforma(actor, number, 'void', { reason }),
);

const attemptWithAReason =
  (move: ProformaMove) => (actor: Actor, number: string, reason: string) =>
    attemptToMoveTheProforma(actor, number, move, { reason });
When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را با دلیل {string} مختومه کند',
  attemptWithAReason('close'),
);
When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را با دلیل {string} بازگشایی کند',
  attemptWithAReason('reopen'),
);

// تأیید / باطل / مختومه / بازگشایی — the move not allowed, the pro-forma out of sight, the roles
// without access (403).
When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را {word} کند',
  (actor: Actor, number: string, verb: string) => {
    const move = proformaMoveNamed(verb);
    return attemptToMoveTheProforma(
      actor,
      number,
      move,
      detailsOfAnAttempt(move),
    );
  },
);

// Viewing — through the browser.

When(
  '{actor} پیش‌فاکتور {string} را مشاهده می کند',
  (actor: Actor, number: string) => viewTheProforma(actor, number),
);

When(
  '{actor} لیست پیش‌فاکتورها را با فیلتر وضعیت {string} مشاهده می کند',
  (actor: Actor, choice: string) =>
    actor.attemptsTo(ViewTheProformaList.withTheStatusFilter(choice)),
);

// Facts — over the API, read by an observer other than the actor.

Then(
  'وضعیت پیش‌فاکتور {string} {string} باشد',
  (number: string, statusLabel: string) =>
    ensureTheProformaStatusIs(number, statusLabel),
);

Then(
  'وضعیت پیش‌فاکتور {string} {string} با تاریخ تأیید {string} باشد',
  (number: string, statusLabel: string, approvalDate: string) =>
    ensureTheProformaStatusIs(number, statusLabel, approvalDate),
);

Then(
  'وضعیت پیش‌فاکتور {string} همچنان {string} باشد',
  (number: string, statusLabel: string) =>
    ensureTheProformaStatusIs(number, statusLabel),
);

// Refusals — the actor's last response, the «تلاش …» just made.

const REFUSALS: Record<string, { status: number; type: string }> = {
  'تاریخ تأیید بعد از امروز': { status: 400, type: 'approval-date-in-future' },
  'تاریخ تأیید قبل از تاریخ پیش‌فاکتور': {
    status: 400,
    type: 'approval-date-before-proforma',
  },
  'پیش‌فاکتور منقضی شده': { status: 409, type: 'proforma-expired' },
  'لزوم ذکر دلیل': { status: 400, type: 'proforma-move-reason-required' },
  'تغییر وضعیت غیرمجاز': { status: 409, type: 'proforma-move-not-allowed' },
  'پیدا نشدن پیش‌فاکتور': { status: 404, type: 'proforma-not-found' },
  'تغییر وضعیت توسط کاربر دیگر': {
    status: 409,
    type: 'proforma-status-changed',
  },
};

Then(
  new RegExp(`^پیغام خطای (${Object.keys(REFUSALS).join('|')}) نشان داده شود$`),
  (refusal: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureProblemDetail(REFUSALS[refusal].status, REFUSALS[refusal].type),
    ),
);

// The pro-forma page, after «… را مشاهده می کند».

Then('اقدامات مجاز آن {string} باشد', (labels: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheMovesOfferedAre(listFrom(labels, /،/)),
  ),
);

Then('هشدارهای آن {string} باشد', (labels: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheWarningsAre(listFrom(labels, /،/))),
);

// Said of a pro-forma's page, of a customer's account page (area 4), of an invoice's page (area 3b)
// and of a receipt on «دریافت پرداخت» alike: the history of the page the scenario last opened (`common/finance-page-context.ts`).
const HISTORY_CHECKS = {
  proforma: EnsureTheHistoryIs,
  'customer-account': EnsureTheAccountHistoryIs,
  invoice: EnsureTheInvoiceHistoryIs,
  'receipt-triage': EnsureTheReceiptHistoryIs,
};

Then(
  'سابقه آن از جدیدترین به قدیمی ترین به صورت زیر باشد',
  (table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      HISTORY_CHECKS[theFinancePageOpened()](table.hashes()),
    ),
);

Then(
  'سابقه پیش‌فاکتور {string} شامل {string} با دلیل {string} باشد',
  (number: string, change: string, reason: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheHistoryOfTheProformaHas(number, change, reason),
    ),
);

// The list, after «… لیست پیش‌فاکتورها را (با فیلتر وضعیت …) مشاهده می کند».

Then('وضعیت پیش‌فاکتورها به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProformaListIs(table.hashes())),
);

// An empty «هشدار» cell is written «-».
Then('هشدارهای پیش‌فاکتورها به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheProformaListIs(
      table.hashes().map((row) => ({
        ...row,
        هشدار: row['هشدار'].trim() === '-' ? '' : row['هشدار'],
      })),
    ),
  ),
);

// finance/invoice-conversion.feature states it. «-», no invoice, is the cell's own text.
Then('تعداد فاکتورهای پیش‌فاکتورها به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProformaListIs(table.hashes())),
);

Then('پیش‌فاکتورهای {string} نمایش داده شوند', (numbers: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheProformasShownAre(listFrom(numbers, /,/)),
  ),
);
