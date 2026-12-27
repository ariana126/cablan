import { DataTable, Given, Then } from '@cucumber/cucumber';
import { actorInTheSpotlight } from '@serenity-js/core';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import {
  EnsureTheProformaFactsAreShown,
  EnsureTheProformaItemsAlertSays,
  EnsureTheProformaItemsAre,
  EnsureTheProformaItemsTotalIs,
} from '../../screenplay/finance/proforma-items';
import {
  AddProformaLinesInNosa,
  LetProformaLinesBeUnreadable,
} from '../../screenplay/finance/sales-documents';

// finance/proforma-items.feature. Reused from elsewhere: the start date and the pro-formas in Nosa
// (finance/viewing-proformas.steps.ts), «… وارد سیستم شده باشد» (step-definitions/common.steps.ts)
// and «… پیش‌فاکتور … را مشاهده می کند» (finance/proforma-status.steps.ts, which also forgets the
// sales documents before each scenario).

Given('اقلام زیر برای پیش‌فاکتورها در نوسا ثبت شده باشند', (table: DataTable) =>
  performAsTheSystemAdmin(
    AddProformaLinesInNosa(
      table.hashes().map((row) => ({
        proformaNumber: row['پیش‌فاکتور'],
        goodsCode: row['کد کالا'],
        goodsName: row['کالا'],
        quantity: row['مقدار'],
        unit: row['واحد'],
        unitPrice: Number(row['قیمت واحد']),
        discount: Number(row['تخفیف']),
        tax: Number(row['مالیات']),
        fare: Number(row['کرایه']),
      })),
    ),
  ),
);

Given('اقلام پیش‌فاکتورها از نوسا خوانده نشود', () =>
  performAsTheSystemAdmin(LetProformaLinesBeUnreadable()),
);

Then('اقلام پیش‌فاکتور دقیقاً به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProformaItemsAre(table.raw())),
);

Then('جمع اقلام پیش‌فاکتور {string} باشد', (total: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProformaItemsTotalIs(total)),
);

Then('مشخصات پیش‌فاکتور {string} نمایش داده شود', (number: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProformaFactsAreShown(number)),
);

Then('در بخش اقلام پیغام {string} نشان داده شود', (message: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProformaItemsAlertSays(message)),
);
