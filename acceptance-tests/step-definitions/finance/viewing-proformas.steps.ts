import { DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { proformaMovesAre } from '../../screenplay/common/proforma-audit-context';
import { withLatinDigits } from '../../screenplay/common/persian-digits';
import {
  AddProformasInNosa,
  LetTheFinanceStartDateBe,
  ProformaInNosa,
} from '../../screenplay/finance/sales-documents';
import {
  EnsureTheNumberOfProformasShownIs,
  EnsureTheProformaListIs,
  EnsureTheProformaListWasWithheld,
  ViewTheProformaList,
} from '../../screenplay/finance/proforma-list';

// «اینکه {actor} وارد سیستم شده باشد» and «پیغام خطای عدم دسترسی نشان داده شود» —
// step-definitions/common.steps.ts.

// زمینه
//
// Both are facts about the world outside Cablan's own records (a startup setting, Nosa's documents),
// made true through the test stack's own doors before anyone is named — so یاشار sets them up and
// the spotlight is left for the scenario's actor.

Given(/^اینکه تاریخ شروع مالی ([۰-۹0-9/]+) باشد$/, (date: string) =>
  performAsTheSystemAdmin(LetTheFinanceStartDateBe(withLatinDigits(date))),
);

const proformasInNosa = (table: DataTable) => {
  // Area 1's moves in this background's scenarios are not watched in the audit log.
  proformaMovesAre('unwatched');
  return performAsTheSystemAdmin(
    AddProformasInNosa(
      table.hashes().map((row): ProformaInNosa => ({
        series: Number(withLatinDigits(row['سری'])),
        number: row['شماره'],
        date: row['تاریخ'],
        // follow-up.feature writes a missing validity date as «-».
        validUntil: ['', '-'].includes(row['اعتبار تا'].trim())
          ? null
          : row['اعتبار تا'],
        // proforma-status.feature's 1405091001 leaves both empty: a customer matching no detail
        // account, which the seeding endpoint takes as `null` (it refuses empty strings).
        customer:
          row['کد تفصیلی'].trim() === '' && row['مشتری'].trim() === ''
            ? null
            : { detailCode: row['کد تفصیلی'], name: row['مشتری'] },
        finalAmount: Number(withLatinDigits(row['مبلغ نهایی'])),
      })),
    ),
  );
};
Given('پیش‌فاکتورهای زیر در نوسا ثبت شده باشند', proformasInNosa);
// A scenario's own, added to its background's (sales-cash-plan.feature).
Given('اینکه پیش‌فاکتورهای زیر در نوسا ثبت شده باشند', proformasInNosa);

// قانون: فقط پیش‌فاکتورهای سری ۲۰ از تاریخ شروع به بعد دیده می‌شوند، جدیدترین اول

When('{actor} لیست پیش‌فاکتورها را مشاهده می کند', (actor: Actor) =>
  actor.attemptsTo(ViewTheProformaList.fromTheMainMenu()),
);

Then('لیست پیش‌فاکتورها دقیقاً به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProformaListIs(table.hashes())),
);

// قانون: فقط مدیرعامل، حسابدار فروش و مدیر فروش به بخش مالی دسترسی دارند

Then(/^([۰-۹0-9]+) پیش‌فاکتور نمایش داده شود$/, (count: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheNumberOfProformasShownIs(Number(withLatinDigits(count))),
  ),
);

When('{actor} تلاش می کند لیست پیش‌فاکتورها را مشاهده کند', (actor: Actor) =>
  actor.attemptsTo(ViewTheProformaList.viaApi()),
);

Then('لیست پیش‌فاکتورها نمایش داده نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheProformaListWasWithheld()),
);
