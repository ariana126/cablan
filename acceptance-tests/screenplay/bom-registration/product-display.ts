import { d, Question, Task } from '@serenity-js/core';
import { contain, Ensure, equals } from '@serenity-js/assertions';
import { Enter, isVisible, Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { BomReportsPage } from '../ui/bom-reports-page';
import { ManufacturingInstructionsPage } from '../ui/manufacturing-instructions-page';
import { ViewBomReportList } from '../bom-reporting/bom-report-list';
import {
  ExportDailyBomReportList,
  TheExportedCellsOfTheRowWhere,
} from '../bom-reporting/bom-report-export';
import { OpenNewMiForm } from './mi-form';

/**
 * product-tree.feature's display rule (R14), all in the browser: the MI form's product picker, the
 * `/boms` list and its Excel export. What a person sees is what is asserted. Its search rule is the
 * product list's (`product-list.ts`).
 */

/** «… در فرم ثبت روش تولید محصول را با «…» جستجو می کند» — typed into the MI form's picker. */
export const SearchTheMiProductPicker = (term: string): Task =>
  Task.where(
    d`#actor searches the MI form's product picker for "${term}"`,
    OpenNewMiForm(),
    Enter.theValue(term).into(ManufacturingInstructionsPage.productSelect()),
  );

const asOneLine = (text: string): string => text.replace(/[\s‌]+/g, ' ').trim();

/** «محصول «…» با کد «…» برای انتخاب نشان داده شود» — offered as «<full name> — <full code>». */
export const EnsureTheMiProductPickerOffers = (
  fullName: string,
  fullCode: string,
): Task =>
  Task.where(
    d`#actor ensures the product picker offers "${fullName}" with code "${fullCode}"`,
    WaitUntil(
      Question.about('the products the picker offers', async (actor) =>
        (
          await actor.answer(
            Text.ofAll(ManufacturingInstructionsPage.productOptions()),
          )
        ).map(asOneLine),
      ),
      contain(`${fullName} — ${fullCode}`),
    ),
  );

/** «… لیست آنالیزهای روزانه را مشاهده می کند» — `/boms`, unfiltered. */
export const ViewTheDailyBomList = (): Task => ViewBomReportList.unfiltered();

/** «آنالیز روزانه «…» محصول «…» با کد «…» را نشان دهد» — its row's «نام محصول» and «کد محصول». */
export const EnsureTheDailyBomListShowsTheProductOf = (
  orderNumber: string,
  fullName: string,
  fullCode: string,
): Task =>
  Task.where(
    d`#actor ensures daily BOM "${orderNumber}" shows product "${fullName}" with code "${fullCode}"`,
    WaitUntil(BomReportsPage.productNameCellOf(orderNumber), isVisible()),
    Ensure.that(
      Question.about(
        d`the product daily BOM "${orderNumber}" shows`,
        async (actor) => ({
          name: asOneLine(
            await actor.answer(
              Text.of(BomReportsPage.productNameCellOf(orderNumber)),
            ),
          ),
          code: asOneLine(
            await actor.answer(
              Text.of(BomReportsPage.productCodeCellOf(orderNumber)),
            ),
          ),
        }),
      ),
      equals({ name: fullName, code: fullCode }),
    ),
  );

/** «… از لیست آنالیزهای روزانه خروجی اکسل می گیرد» — the step names no format; one row per daily
 * BOM is the one where a row is a daily BOM. */
export const ExportTheDailyBomList = (): Task =>
  ExportDailyBomReportList.usingFormat('هر آنالیز روزانه یک ردیف');

/** «ردیف آنالیز روزانه «…» در فایل، محصول «…» و کد «…» را داشته باشد» — its «نام محصول» and «کد
 * محصول» cells (the column added beside the product's, the plan's Contract). */
export const EnsureTheExportedRowShowsTheProductOf = (
  orderNumber: string,
  fullName: string,
  fullCode: string,
): Task =>
  Task.where(
    d`#actor ensures the exported row of "${orderNumber}" shows product "${fullName}" with code "${fullCode}"`,
    Ensure.that(
      TheExportedCellsOfTheRowWhere('شماره سفارش', orderNumber, [
        'نام محصول',
        'کد محصول',
      ]),
      equals([fullName, fullCode]),
    ),
  );
