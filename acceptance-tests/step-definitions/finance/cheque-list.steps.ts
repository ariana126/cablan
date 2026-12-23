import { DataTable, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import {
  attemptToViewTheCheques,
  EnsureTheChequeIsMarked,
  EnsureTheChequeIsNotListed,
  EnsureTheChequeListSays,
  EnsureTheChequeNumbersAre,
  EnsureTheChequesAre,
  EnsureTheTotalIs,
  EnsureTheTotalOf,
  viewEveryCheque,
  viewTheCheques,
  viewTheChequesInState,
  viewTheChequesOfTheCustomerDueWithin,
} from '../../screenplay/finance/cheque-list';
import { EnsureTheListWasWithheld } from '../../screenplay/finance/page-reading';

// finance/cheque-list.feature (finance area 8, issue #188). Every precondition is an earlier area's
// («گردش چک …» is cheques.steps.ts's). Each «پیغام "…"» is written out, since other pages' features
// define their own.

When('{actor} چک‌های دریافتی را مشاهده می کند', (actor: Actor) =>
  viewTheCheques(actor),
);

When(
  '{actor} همه چک‌های دریافتی را بدون بازه سررسید مشاهده می کند',
  (actor: Actor) => viewEveryCheque(actor),
);

When(
  '{actor} چک‌های دریافتی با وضعیت {string} را مشاهده می کند',
  (actor: Actor, state: string) => viewTheChequesInState(actor, state),
);
// «و وقتی …»: the second «وقتی» of a scenario is part of the step's text.
When(
  'وقتی {actor} چک‌های دریافتی با وضعیت {string} را مشاهده می کند',
  (actor: Actor, state: string) => viewTheChequesInState(actor, state),
);

When(
  '{actor} چک‌های دریافتی مشتری {string} با سررسید از {string} تا {string} را مشاهده می کند',
  (actor: Actor, customer: string, from: string, to: string) =>
    viewTheChequesOfTheCustomerDueWithin(actor, customer, from, to),
);

When('{actor} تلاش می کند چک‌های دریافتی را مشاهده کند', (actor: Actor) =>
  attemptToViewTheCheques(actor),
);

Then('چک‌ها به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheChequesAre(table.hashes())),
);

Then('شماره چک‌ها به ترتیب {string} باشد', (numbers: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheChequeNumbersAre(numbers)),
);

Then(
  'چک {string} با نشان {string} و تخصیص‌نیافته {string} در فهرست باشد',
  (number: string, mark: string, unallocated: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheChequeIsMarked(number, mark, unallocated),
    ),
);

Then('چک {string} در فهرست نباشد', (number: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheChequeIsNotListed(number)),
);

Then('جمع چک‌ها {string} باشد', (total: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheTotalIs(total)),
);

Then(
  'جمع وضعیت {string} {string} و جمع وضعیت {string} {string} باشد',
  (first: string, firstTotal: string, second: string, secondTotal: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheTotalOf(first, firstTotal),
      EnsureTheTotalOf(second, secondTotal),
    ),
);

Then('جمع "خارج از فرآیند فروش" {string} باشد', (total: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheTotalOf('خارج از فرآیند فروش', total),
  ),
);

Then(
  /^پیغام "(چک‌های دریافت‌شده پیش از [\d/]+ در این فهرست نیست\.|چکی با این مشخصات یافت نشد\.|\d+ چک با این وضعیت بیرون بازه است\.|\d+ سطر چک به مبلغ [\d,]+ ریال با چک‌های سند خود نمی‌خواند و در این فهرست نیست\.)" نشان داده شود$/,
  (sentence: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheChequeListSays(sentence)),
);

Then('فهرست چک‌های دریافتی نمایش داده نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheListWasWithheld()),
);
