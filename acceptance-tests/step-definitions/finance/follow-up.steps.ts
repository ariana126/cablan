import { DataTable, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import {
  attemptToViewTheFollowUps,
  EnsureNoItemIsAbout,
  EnsureTheGroupIsNotShown,
  EnsureTheGroupIsShown,
  EnsureTheGroupsAre,
  EnsureTheGroupSaysHowItIsClosed,
  EnsureTheItemsAre,
  EnsureTheItemsInclude,
  viewEveryFollowUp,
  viewTheFollowUpsOfTheCustomer,
  viewTheFollowUpsOfTheKind,
} from '../../screenplay/finance/follow-up';
import { EnsureTheListWasWithheld } from '../../screenplay/finance/page-reading';

// finance/follow-up.feature (finance area 8, issue #188). Every precondition is an earlier area's;
// «پیغام خطای عدم دسترسی …» is step-definitions/common.steps.ts's.

When('{actor} پیگیری‌ها را مشاهده می کند', (actor: Actor) =>
  viewEveryFollowUp(actor),
);

When(
  '{actor} پیگیری‌های مشتری {string} را مشاهده می کند',
  (actor: Actor, customer: string) =>
    viewTheFollowUpsOfTheCustomer(actor, customer),
);

When(
  '{actor} پیگیری‌های نوع {string} را مشاهده می کند',
  (actor: Actor, kind: string) => viewTheFollowUpsOfTheKind(actor, kind),
);

When('{actor} تلاش می کند پیگیری‌ها را مشاهده کند', (actor: Actor) =>
  attemptToViewTheFollowUps(actor),
);

Then('گروه‌های پیگیری به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheGroupsAre(table.hashes())),
);

Then('پیگیری‌ها گروه {string} داشته باشد', (group: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheGroupIsShown(group)),
);

Then('پیگیری‌ها گروه {string} نداشته باشد', (group: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheGroupIsNotShown(group)),
);

Then('راهنمای گروه {string} {string} باشد', (group: string, line: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheGroupSaysHowItIsClosed(group, line),
  ),
);

Then('موارد پیگیری به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheItemsAre(table.hashes())),
);

const itemsInclude = (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheItemsInclude(table.hashes()));
Then('موارد پیگیری شامل ردیف زیر باشد', itemsInclude);
Then('موارد پیگیری شامل ردیف‌های زیر باشد', itemsInclude);

Then('پیش‌فاکتور {string} در پیگیری‌ها نباشد', (number: string) =>
  actorInTheSpotlight().attemptsTo(EnsureNoItemIsAbout(number)),
);

Then('پیگیری‌ها نمایش داده نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheListWasWithheld()),
);
