import { DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import {
  auditEntryWasStagedAt,
  EnsureTheShiftOfTheEntryBy,
} from '../../screenplay/audit-logging/audit-log-shifts';
import { ViewAuditLog } from '../../screenplay/audit-logging/view-audit-log';
import {
  parseShiftRefs,
  shiftNamed,
} from '../../screenplay/common/time-filter';
import {
  recentShiftsPresetNamed,
  ResolveRecentShifts,
  TheRecentShifts,
} from '../../screenplay/shift-scheduling/recent-shifts';
import { shiftsFrom } from '../../screenplay/shift-scheduling/shift-program-details';
import { shiftDayWasCorrectedBy } from '../../screenplay/shift-scheduling/shift-program-preconditions';

// «اینکه رویدادهای زیر در سیستم ثبت شده باشند:», «… بدون فیلتر مشاهده می کند» and «فقط رویدادهای
// ردیف … نمایش داده شود» are viewing-audit-log.steps.ts's; the Background's shift program is
// shift-scheduling/shift-programs.steps.ts's.

Given(
  'اینکه رویدادی توسط {actorName} در {string} ساعت {string} ثبت شده باشد',
  (personaName: string, date: string, time: string) =>
    auditEntryWasStagedAt(personaName, date, time),
);

Given(
  '{actorName} شیفت های روز {string} را به صورت زیر اصلاح کرده باشد',
  (personaName: string, date: string, table: DataTable) =>
    shiftDayWasCorrectedBy(personaName, date, shiftsFrom(table.hashes())),
);

When(
  '{actor} لیست رویدادهای سیستم را با فیلتر شیفت {string} مشاهده می کند',
  (actor: Actor, shift: string) =>
    actor.attemptsTo(ViewAuditLog.viaApiUsing({ shifts: [shiftNamed(shift)] })),
);

When(
  '{actor} لیست رویدادهای سیستم را با فیلتر شیفت های {string} مشاهده می کند',
  (actor: Actor, shifts: string) =>
    actor.attemptsTo(
      ViewAuditLog.viaApiUsing({ shifts: parseShiftRefs(shifts) }),
    ),
);

When(
  '{actor} لیست رویدادهای سیستم را با بازه آماده {string} مشاهده می کند',
  async (actor: Actor, preset: string) => {
    await actor.attemptsTo(
      ResolveRecentShifts.viaApi(recentShiftsPresetNamed(preset)),
    );
    await actor.attemptsTo(
      ViewAuditLog.viaApiUsing({
        shifts: await actor.answer(TheRecentShifts()),
      }),
    );
  },
);

Then(
  'شیفت رویداد {actorName} {string} باشد',
  (personaName: string, expected: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheShiftOfTheEntryBy(personaName, expected),
    ),
);
