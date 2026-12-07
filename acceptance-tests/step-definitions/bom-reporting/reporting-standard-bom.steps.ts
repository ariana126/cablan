import { When, Then, DataTable } from '@cucumber/cucumber';
import { Actor, actorCalled, actorInTheSpotlight } from '@serenity-js/core';
import {
  AttemptToViewStandardBomReportListWithoutLoggingIn,
  anonymousVisitorActorName,
  EnsureAllRegisteredStandardBomsAreShown,
  EnsureOnlyStandardBomsWithMiCodesShown,
  EnsureStandardBomsShownInOrder,
  ViewStandardBomReportList,
} from '../../screenplay/bom-reporting/standard-bom-report-list';
import {
  EnsureTheDetailWeightIs,
  OpenStandardBomReportDetails,
  OpenThePreviousStandardBomReportDetailsOf,
} from '../../screenplay/bom-reporting/standard-bom-report-details';
import { EnsureTheReportRowsAre } from '../../screenplay/bom-reporting/standard-bom-report-list';
import { theBackgroundMiCodes } from '../../screenplay/bom-reporting/standard-bom-report-fixtures';
import {
  AttemptToExportTheStandardBomList,
  AttemptToViewTheStandardBomList,
} from '../../screenplay/bom-reporting/standard-bom-report-access';

const splitValues = (csv: string): string[] =>
  csv.split(',').map((value) => value.trim());

When(
  '{actor} لیست آنالیز های استاندارد را بدون فیلتر مشاهده می کند',
  (actor: Actor) => actor.attemptsTo(ViewStandardBomReportList.unfiltered()),
);

Then('تمام آنالیز های استاندارد ثبت شده نمایش داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureAllRegisteredStandardBomsAreShown(theBackgroundMiCodes()),
  ),
);

Then(
  'فقط آنالیز های استاندارد با کد MI {string} نمایش داده شود',
  (miCodesCsv: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureOnlyStandardBomsWithMiCodesShown(miCodesCsv),
    ),
);

Then('آنالیز های استاندارد به ترتیب زیر نمایش داده شود', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureStandardBomsShownInOrder(table.rows().map((row) => row[0])),
  ),
);

// Sorting: default order is ascending by product name (already established by unfiltered view)
// "ترتیب معکوس" — reverse to descending
When(
  '{actor} ترتیب مرتب سازی لیست آنالیز های استاندارد بر اساس نام محصول را معکوس می کند',
  (actor: Actor) =>
    actor.attemptsTo(ViewStandardBomReportList.sortedByProductNameDesc()),
);

When(
  '{actor} جزئیات آنالیز استاندارد با کد MI {string} را باز می کند',
  (actor: Actor, miCode: string) =>
    actor.attemptsTo(OpenStandardBomReportDetails(miCode)),
);

When(
  '{actor} لیست آنالیز های استاندارد را با انتخاب مقادیر {string} برای فیلتر {string} مشاهده می کند',
  (actor: Actor, valuesCsv: string, field: string) =>
    actor.attemptsTo(
      ViewStandardBomReportList.filteredBySelectingValuesFor(
        field,
        splitValues(valuesCsv),
      ),
    ),
);

When(
  '{actor} لیست آنالیز های استاندارد را با انتخاب مقادیر زیر مشاهده می کند',
  (actor: Actor, table: DataTable) => {
    const filters = table.hashes().map((row) => ({
      field: row['فیلد'],
      values: splitValues(row['مقادیر انتخاب شده']),
    }));
    return actor.attemptsTo(
      ViewStandardBomReportList.filteredByCombination(filters),
    );
  },
);

When(
  '{actor} لیست آنالیز های استاندارد را با عدم انتخاب مقدار {string} برای فیلتر {string} مشاهده می کند',
  (actor: Actor, value: string, field: string) =>
    actor.attemptsTo(
      ViewStandardBomReportList.withValueDeselectedFor(field, value),
    ),
);

When(
  '{actor} لیست آنالیز های استاندارد را با عدم انتخاب همه مقادیر فیلتر {string} مشاهده می کند',
  (actor: Actor, field: string) =>
    actor.attemptsTo(
      ViewStandardBomReportList.withAllValuesDeselectedFor(field),
    ),
);

When('{actor} لیست آنالیز های استاندارد را مشاهده می کند', (actor: Actor) =>
  actor.attemptsTo(ViewStandardBomReportList.unfiltered()),
);

// Steps shared with reporting-bom.feature live in step-definitions/bom-reporting/common.steps.ts,
// which dispatches on `currentReportKind()` from the `Given` that established the background.
// Defining them here would be ambiguous and fails the build.

// Auth rule: anonymous access attempt — standard-BOM-only, no shared counterpart.
When(
  'کاربری که وارد سیستم نشده تلاش می کند لیست آنالیز های استاندارد را مشاهده کند',
  () =>
    actorCalled(anonymousVisitorActorName).attemptsTo(
      AttemptToViewStandardBomReportListWithoutLoggingIn(),
    ),
);

// قانون: بازرس کنترل کیفیت به لیست آنالیز های استاندارد دسترسی ندارد (issue #130)
//
// Both refusals are the backend's 403, so the attempts go over HTTP
// (`standard-bom-report-access.ts`); «پیغام خطای عدم دسترسی نشان داده شود» is
// step-definitions/common.steps.ts's.
When(
  '{actor} تلاش می کند لیست آنالیز های استاندارد را مشاهده کند',
  (actor: Actor) => actor.attemptsTo(AttemptToViewTheStandardBomList.viaApi()),
);

When(
  '{actor} تلاش می کند از لیست آنالیز های استاندارد خروجی بگیرد',
  (actor: Actor) =>
    actor.attemptsTo(AttemptToExportTheStandardBomList.viaApi()),
);

// قانون: آنالیز های استاندارد یک روش تولید با تاریخ ثبت و نشان «جاری» از هم تشخیص داده می شوند (MI,
// plan `2026-12-07-manufacturing-information.md`). «آنالیز استاندارد جدیدی برای روش تولید … با وزن …
// ثبت شده باشد» is step-definitions/common.steps.ts's; the list and the details are the browser's.

Then(
  'آنالیز های استاندارد زیر به ترتیب ثبت نمایش داده شود',
  (table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheReportRowsAre(
        table.hashes().map((row) => ({
          miCode: row['کد MI'],
          productName: row['نام محصول'],
          current: row['جاری'],
        })),
      ),
    ),
);

When(
  '{actor} جزئیات آنالیز استاندارد قبلی روش تولید {string} را باز می کند',
  (actor: Actor, miCode: string) =>
    actor.attemptsTo(OpenThePreviousStandardBomReportDetailsOf(miCode)),
);

Then(
  'وزن مواد اولیه {string} جز {string} در جزئیات {string} نمایش داده شود',
  (materialName: string, componentName: string, weight: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheDetailWeightIs(componentName, materialName, weight),
    ),
);
