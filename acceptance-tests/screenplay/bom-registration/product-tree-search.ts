import { d, Question, QuestionAdapter, Task } from '@serenity-js/core';
import { contain, Ensure, equals, isPresent } from '@serenity-js/assertions';
import { Enter, isVisible, Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { BomReportsPage } from '../ui/bom-reports-page';
import { ProductTreePage } from '../ui/product-tree-page';
import { ManufacturingInstructionsPage } from '../ui/manufacturing-instructions-page';
import { ViewBomReportList } from '../bom-reporting/bom-report-list';
import {
  ExportDailyBomReportList,
  TheExportedCellsOfTheRowWhere,
} from '../bom-reporting/bom-report-export';
import { ownNameOf, segmentsOf } from './product-path';
import { LocateProductsPage } from './products-form';
import { OpenNewMiForm } from './mi-form';

/**
 * product-tree.feature's search rule (R13) and its display rule (R14), all in the browser: the
 * tree's «جستجو در محصولات» box, the standard BOM form's product picker, the `/boms` list and its
 * Excel export. What a person sees is what is asserted.
 */

/** «… درخت محصولات را با «…» جستجو می کند» */
export const SearchTheProductTree = (term: string): Task =>
  Task.where(
    d`#actor searches the product tree for "${term}"`,
    LocateProductsPage(),
    // Present, not visible: see `products-form.ts#RevealTheTreeNode`.
    WaitUntil(ProductTreePage.searchBox(), isPresent()),
    Enter.theValue(term).into(ProductTreePage.searchBox()),
  );

/**
 * What the tree shows, measured against `names`: how many nodes it shows in all, and which of
 * `names` it does not show. Nodes are named by their own names; every scenario's expected names are
 * distinct, so the count and the presence of each together say "exactly these".
 */
const TheTreeShowsExactly = (
  names: string[],
): QuestionAdapter<{ shown: number; missing: string[] }> =>
  Question.about(
    d`what the product tree shows, against ${names}`,
    async (actor) => {
      const missing: string[] = [];
      for (const name of names) {
        const node = await actor.answer(ProductTreePage.node(name));
        if (!(await node.isVisible())) {
          missing.push(name);
        }
      }
      return {
        shown: await actor.answer(ProductTreePage.nodes().count()),
        missing,
      };
    },
  );

const EnsureTheTreeShowsExactly = (names: string[]): Task =>
  Task.where(
    d`#actor ensures the product tree shows exactly ${names}`,
    WaitUntil(
      TheTreeShowsExactly(names),
      equals({ shown: names.length, missing: [] as string[] }),
    ),
  );

/** «فقط محصول «A › B › X» همراه با پوشه های «A › B» نشان داده شود» */
export const EnsureOnlyTheProductAndItsFoldersAreShown = (
  productPath: string,
  folderPath: string,
): Task =>
  EnsureTheTreeShowsExactly([
    ...segmentsOf(folderPath),
    ownNameOf(productPath),
  ]);

/** «فقط محصولات «X» و «Y» نشان داده شوند» — root products, nothing else. */
export const EnsureOnlyTheseProductsAreShown = (paths: string[]): Task =>
  EnsureTheTreeShowsExactly(paths.map(ownNameOf));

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
