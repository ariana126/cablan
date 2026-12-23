import { DataTable, Then } from '@cucumber/cucumber';
import { actorInTheSpotlight } from '@serenity-js/core';
import {
  EnsureTheAccountPageDoesNotSay,
  EnsureTheAccountPageSays,
  ensureTheAccountHasNoFirmObligations,
  ensureTheFirmObligationsOfTheAccountAre,
  EnsureTheFirmTotalsAre,
  EnsureTheStatementIs,
  EnsureTheStatementIsEmpty,
  EnsureTheStatusInTheStatementIs,
  EnsureTheTotalsAre,
} from '../../screenplay/finance/customer-statement';

// finance/customer-statement.feature (finance area 8, issue #188). «… حساب مشتری … را مشاهده می کند»
// is receipts-and-credit.steps.ts's; every precondition is an earlier area's. Each «پیغام "…"» is
// written out, since other pages' features define their own.

Then('صورت‌حساب تعهدات آن به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheStatementIs(table.hashes())),
);

Then('جمع تعهدات آن به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheTotalsAre(table.hashes())),
);

Then('جمع تعهدات قطعی آن به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheFirmTotalsAre(table.hashes())),
);

Then(
  'وضعیت {string} در صورت‌حساب تعهدات آن {string} باشد',
  (obligation: string, status: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheStatusInTheStatementIs(obligation, status),
    ),
);

Then('پیغام "تعهدی ندارد." در صورت‌حساب تعهدات آن نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheStatementIsEmpty()),
);

Then(
  /^پیغام "(اعتبار و دریافت تخصیص‌نیافته از این مبالغ کم نشده است\.|\d+ فاکتور این مشتری به مبلغ [\d,]+ ریال شرایط تسویه ندارد و در این صورت‌حساب نیامده است\.)" نشان داده شود$/,
  (sentence: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheAccountPageSays(sentence)),
);

Then(
  /^پیغام "(شرایط تسویه ندارد و در این صورت‌حساب نیامده است)" نشان داده نشود$/,
  (sentence: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheAccountPageDoesNotSay(sentence)),
);

// Areas 3b, 4 and 7's: the statement's firm rows of the customer named.

Then(
  'تعهدات قطعی حساب مشتری {string} به صورت زیر باشد',
  (customer: string, table: DataTable) =>
    ensureTheFirmObligationsOfTheAccountAre(customer, table.hashes()),
);

Then('تعهدات قطعی حساب مشتری {string} خالی باشد', (customer: string) =>
  ensureTheAccountHasNoFirmObligations(customer),
);
