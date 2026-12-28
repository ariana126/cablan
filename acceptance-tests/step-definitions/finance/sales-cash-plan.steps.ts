import { DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { escapedForARegExp } from '../../screenplay/common/text-patterns';
import {
  allocateAsAPrecondition,
  settlementRowFromGherkin,
} from '../../screenplay/finance/receipts-and-credit';
import {
  attemptToViewThePlan,
  attemptToViewThePlanOver,
  EnsureNoDecisionIsOfKind,
  EnsureTheChequeIsInTheDetails,
  EnsureTheDecisionsAre,
  EnsureTheDecisionsInclude,
  EnsureTheDetailsAddUpTo,
  EnsureTheDetailsAre,
  EnsureTheFigureIs,
  EnsureThePeriodsAre,
  EnsureThePlanPageSays,
  EnsureThePlanRowsAre,
  EnsureThePlanWasWithheld,
  EnsureTheRangeWasRefusedWith,
  EnsureTheUnspentCreditIs,
  EnsureTheWaitingMoneyIs,
  openTheFigure,
  RANGE_REFUSAL_MESSAGES,
  viewThePlan,
} from '../../screenplay/finance/sales-cash-plan';

// finance/sales-cash-plan.feature (finance area 6, issue #184). Every other precondition is an
// earlier area's: pro-formas, «اینکه …» included (viewing-proformas.steps.ts), terms and Nosa's final
// amount (settlement-terms.steps.ts), approvals (proforma-status.steps.ts), deliveries, invoices and
// their conversion (invoice-conversion.steps.ts), receipts, cheques, allocations and credit
// (receipts-and-credit.steps.ts), the treasurer's decisions (receipt-triage.steps.ts), «گردش چک …»
// (cheques.steps.ts); the logins and «پیغام خطای عدم دسترسی …» are step-definitions/common.steps.ts's.

Given(
  '(اینکه ){actorName} {receipt} را به صورت زیر تخصیص داده باشد',
  (personaName: string, receipt: string, table: DataTable) =>
    allocateAsAPrecondition(
      personaName,
      receipt,
      table.hashes().map(settlementRowFromGherkin),
    ),
);

// Viewing the plan and opening a figure — through the page.

When('{actor} تراز فروش را مشاهده می کند', (actor: Actor) =>
  viewThePlan(actor),
);

When(
  '{actor} تراز فروش را {word} از {string} تا {string} مشاهده می کند',
  (actor: Actor, unit: string, from: string, to: string) =>
    viewThePlan(actor, { unit, from, to }),
);

When(
  '{actor} تراز فروش مشتری {string} را {word} از {string} تا {string} مشاهده می کند',
  (actor: Actor, customer: string, unit: string, from: string, to: string) =>
    viewThePlan(actor, { unit, from, to }, customer),
);

When(
  '{actor} در تراز فروش {word} از {string} تا {string} {planColumn} {string} را باز می کند',
  (
    actor: Actor,
    unit: string,
    from: string,
    to: string,
    column: string,
    period: string,
  ) => openTheFigure(actor, { unit, from, to }, column, period),
);

// «تلاش …» — over the API as the actor, a refusal required.

When('{actor} تلاش می کند تراز فروش را مشاهده کند', (actor: Actor) =>
  attemptToViewThePlan(actor),
);

When(
  '{actor} تلاش می کند تراز فروش را {word} از {string} تا {string} مشاهده کند',
  (actor: Actor, unit: string, from: string, to: string) =>
    attemptToViewThePlanOver(actor, { unit, from, to }),
);

// The rows.

Then('ردیف‌های تراز به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureThePlanRowsAre(table.hashes())),
);

Then('دوره‌های تراز {string} باشد', (periods: string) =>
  actorInTheSpotlight().attemptsTo(EnsureThePeriodsAre(periods)),
);

Then(
  '{planColumn} {string} (همچنان ){string} باشد',
  (column: string, period: string, amount: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheFigureIs(column, period, amount)),
);

Then(
  '{planColumn} و {planColumn} {string} هر دو {string} باشد',
  (first: string, second: string, period: string, amount: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheFigureIs(first, period, amount),
      EnsureTheFigureIs(second, period, amount),
    ),
);

Then(
  'تخصیص‌نیافته {string} ریال و اعتبار مصرف‌نشده {string} ریال با توضیح {string} نشان داده شود',
  (unallocated: string, credit: string, explanation: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheWaitingMoneyIs(unallocated, credit, explanation),
    ),
);

Then('اعتبار مصرف‌نشده تراز {string} ریال باشد', (amount: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheUnspentCreditIs(amount)),
);

// The details of the figure opened.

Then('جزئیات آن به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheDetailsAre(table.hashes())),
);

Then(
  'چک {string} با مبلغ {string} و وضعیت {string} در جزئیات آن باشد',
  (number: string, amount: string, state: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheChequeIsInTheDetails(number, amount, state),
    ),
);

Then(
  'جمع جزئیات با {planColumn} {string} یعنی {string} برابر باشد',
  (column: string, period: string, amount: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheDetailsAddUpTo(column, period, amount),
    ),
);

// What needs a decision.

Then('موارد نیازمند تعیین تکلیف به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheDecisionsAre(table.hashes())),
);

Then('موارد نیازمند تعیین تکلیف شامل ردیف زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheDecisionsInclude(table.hashes())),
);

Then('موارد نیازمند تعیین تکلیف از نوع {string} نباشد', (kind: string) =>
  actorInTheSpotlight().attemptsTo(EnsureNoDecisionIsOfKind(kind)),
);

Then('جمع موارد {string} باشد', (summary: string) =>
  actorInTheSpotlight().attemptsTo(EnsureThePlanPageSays(summary)),
);

// Messages. Not one «پیغام {string} …»: other features say their own texts in the same words.

const PLAN_SENTENCES = [
  'داده‌های تراز تا \\d{4}/\\d{2}/\\d{2} ادامه دارد\\.',
  'موردی برای تعیین تکلیف نیست\\.',
  '\\d+ فاکتور به مبلغ [\\d,]+ ریال شرایط تسویه ندارد و در تعهد قطعی نیامده است\\.',
  'تسویه با کالا \\(مانند مس\\) هنوز از وصول نقدی جدا نشده و واریزی‌های بدون مشتری در این گزارش نیست\\.',
];

Then(
  new RegExp(`^پیغام "(${PLAN_SENTENCES.join('|')})" نشان داده شود$`),
  (sentence: string) =>
    actorInTheSpotlight().attemptsTo(EnsureThePlanPageSays(sentence)),
);

Then(
  new RegExp(
    `^پیغام "(${RANGE_REFUSAL_MESSAGES.map(escapedForARegExp).join('|')})" نشان داده شود$`,
  ),
  (message: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheRangeWasRefusedWith(message)),
);

Then('تراز فروش نمایش داده نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureThePlanWasWithheld()),
);
