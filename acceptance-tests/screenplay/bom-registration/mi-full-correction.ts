import { Activity, d, Question, Task } from '@serenity-js/core';
import { Ensure, equals, includes, isLessThan } from '@serenity-js/assertions';
import { LastResponse } from '@serenity-js/rest';
import { Click, isVisible, Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { withLatinDigits } from '../common/persian-digits';
import {
  ConfirmTheCorrection,
  DeclineTheCorrection,
} from '../common/correction-confirmation';
import { CorrectionConfirmationDialog } from '../ui/correction-confirmation-dialog';
import { ManufacturingInstructionsPage as MiPage } from '../ui/manufacturing-instructions-page';
import { BomReportsPage } from '../ui/bom-reports-page';
import { LocateTheDailyBomCardUnderProduct } from '../bom-analyzing/bom-dashboard-product-details';
import { ViewBomReportList } from '../bom-reporting/bom-report-list';
import {
  ExportDailyBomReportList,
  TheExportedCellsOfTheRowWhere,
} from '../bom-reporting/bom-report-export';
import {
  ChooseTheProductOfTheMi,
  EnterTheMiCode,
  OpenEditMiForm,
  RemoveTheComponentRow,
  RemoveTheMaterialRow,
} from './mi-form';
import { PatchTheMi } from './manufacturing-instruction';

/**
 * The System Admin's full correction of an MI in use (issue #147, design
 * `docs/superpowers/specs/2026-12-08-system-admin-full-mi-correction-design.md`): besides what issues
 * #122/#126/#136 allowed, its MI code, its product and removing a component or a material — every
 * one confirmed in issue #110's dialog, which first says which records the correction affects.
 * Driven through the MI's edit form (`mi-form.ts`); the passive removal goes over HTTP.
 *
 * ASSUMPTION (until the frontend builds it): for the System Admin, the edit form of an MI in use
 * leaves «کد MI», the «محصول» picker and every «حذف جز» / «حذف مواد اولیه» enabled, and submitting
 * such a correction opens the correction confirmation (`ui/correction-confirmation-dialog.ts`).
 */

/** One change made in the open edit form — several make one correction. */
export const ChangeInTheMiForm = {
  /** «کد MI روش تولید … را به «…» تغییر می دهد». */
  miCodeTo: (newMiCode: string): Activity => EnterTheMiCode(newMiCode),

  /** «محصول روش تولید … را به «…» تغییر می دهد» — picked in the «محصول» picker. */
  productTo: (productName: string): Activity =>
    ChooseTheProductOfTheMi(productName),

  /** «مواد اولیه «…» را از جز «…» … حذف می کند». */
  removingMaterial: (componentName: string, materialName: string): Activity =>
    RemoveTheMaterialRow(componentName, materialName),

  /** «جز «…» را از روش تولید … حذف می کند». */
  removingComponent: (componentName: string): Activity =>
    RemoveTheComponentRow(componentName),
};

/** The edit form of `miCode`, opened and changed, not yet submitted. */
const DraftTheCorrection = (miCode: string, changes: Activity[]): Task =>
  Task.where(
    d`#actor drafts a correction of MI "${miCode}" in its edit form`,
    OpenEditMiForm(miCode),
    ...changes,
  );

export const CorrectTheMi = {
  /** «… و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند» — confirmed, then the form closes. */
  confirming: (miCode: string, ...changes: Activity[]): Task =>
    Task.where(
      d`#actor corrects MI "${miCode}", confirming it`,
      DraftTheCorrection(miCode, changes),
      Click.on(MiPage.submitButton()),
      ConfirmTheCorrection(),
      WaitUntil(MiPage.submitButton(), isGone()),
    ),

  /** «… اما اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند» — the confirmation declined. */
  withoutConfirming: (miCode: string, ...changes: Activity[]): Task =>
    Task.where(
      d`#actor changes MI "${miCode}" without confirming it`,
      DraftTheCorrection(miCode, changes),
      Click.on(MiPage.submitButton()),
      DeclineTheCorrection(),
    ),

  /** «… تغییر می دهد» with nothing after it: submitted, the confirmation left open to be read. */
  leavingTheConfirmationOpen: (miCode: string, ...changes: Activity[]): Task =>
    Task.where(
      d`#actor changes MI "${miCode}" and is asked to confirm it`,
      DraftTheCorrection(miCode, changes),
      Click.on(MiPage.submitButton()),
      WaitUntil(CorrectionConfirmationDialog.dialog(), isVisible()),
    ),
};

/**
 * «یاشار مواد اولیه «…» را از جز «…» روش تولید «…» حذف کرده باشد» — `PATCH
 * manufacturing-instructions/:id` with `applyToRelatedRecords: true` and the composition sent back
 * without the line (a line the body omits is removed, the design's request), checked to succeed.
 */
export const RemoveFromTheMiComposition = {
  viaApiUsing: (
    miCode: string,
    componentName: string,
    materialName: string,
  ): Task =>
    Task.where(
      d`#actor has removed "${materialName}" from "${componentName}" of MI "${miCode}" (via API)`,
      PatchTheMi(miCode, (mi) => {
        const component = mi.components.find(
          (candidate) => candidate.name === componentName,
        );
        if (
          !component?.materials.some(
            (material) => material.name === materialName,
          )
        ) {
          throw new Error(
            `Component "${componentName}" of MI "${miCode}" holds no "${materialName}".`,
          );
        }
        return {
          applyToRelatedRecords: true,
          components: mi.components.map((line) => ({
            componentId: line.componentId,
            materials: line.materials
              .filter(
                (material) =>
                  line.name !== componentName || material.name !== materialName,
              )
              .map(({ materialId }) => ({ materialId })),
          })),
        };
      }),
      Ensure.that(LastResponse.status(), isLessThan(300)),
    ),
};

// ---------------------------------------------------------------------------------------------
// What the confirmation says before it is given

/** What the affected records are, as the Gherkin states them. */
export interface AffectedRecords {
  standardBomCount: number;
  orderCount: number;
  orderNumbers: string[];
  dailyBomCount: number;
  dailyBomOrderNumbers: string[];
}

const quoted = (names: string[]): string =>
  names.map((name) => `"${name}"`).join('، ');

/** The plan's pinned sentence, as the Gherkin writes it. */
const theSentenceAbout = (affected: AffectedRecords): string =>
  `این اصلاح روی ${affected.standardBomCount} آنالیز استاندارد، ` +
  `${affected.orderCount} سفارش ${quoted(affected.orderNumbers)} و ` +
  `${affected.dailyBomCount} آنالیز روزانه ${quoted(affected.dailyBomOrderNumbers)} اثر می گذارد`;

/**
 * Text made comparable with a Gherkin literal, as the plan pins it: digits Latin, «» and "" alike,
 * bidi marks dropped and every run of whitespace — ZWNJ included — one space.
 */
const asComparable = (text: string): string =>
  withLatinDigits(text)
    .replace(/[‎‏؜‪-‮⁦-⁩]/g, '')
    .replace(/[«»“”]/g, '"')
    .replace(/[\s‌]+/g, ' ')
    .trim();

/**
 * «پیش از تایید به او گفته شود که این اصلاح روی … اثر می گذارد» — the open correction confirmation
 * says the sentence (it loads the dependents first, so it is waited for). ASSUMPTION: the sentence
 * is text inside the confirmation dialog (`role="dialog"`, «اعمال در اطلاعات و سوابق مرتبط»); the
 * dialog's whole text is read, so where in it the sentence sits is the frontend's to choose.
 */
export const EnsureToldWhatTheCorrectionAffects = (
  affected: AffectedRecords,
): Task =>
  Task.where(
    d`#actor ensures they are told the correction affects ${affected}`,
    WaitUntil(CorrectionConfirmationDialog.dialog(), isVisible()),
    WaitUntil(
      Question.about('what the correction confirmation says', async (actor) =>
        asComparable(
          await actor.answer(Text.of(CorrectionConfirmationDialog.dialog())),
        ),
      ),
      includes(asComparable(theSentenceAbout(affected))),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Where a daily BOM is seen under its product

const asOneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * «آنالیز روزانه «…» در داشبورد، گزارش آنالیز های روزانه و خروجی اکسل آن زیر محصول «…» دیده شود» —
 * read where a visitor reads it: its card in that product's dashboard panel (no date range, the
 * default «در انتظار تایید» view — the daily BOM is pending), its row's «نام محصول» on `/boms`, and
 * the «نام محصول» of its row in that list's one-row-per-daily-BOM export.
 */
export const EnsureTheDailyBomIsSeenUnderProduct = (
  orderNumber: string,
  productName: string,
): Task =>
  Task.where(
    d`#actor ensures daily BOM "${orderNumber}" is seen under product "${productName}"`,
    LocateTheDailyBomCardUnderProduct(productName, orderNumber),
    ViewBomReportList.unfiltered(),
    WaitUntil(BomReportsPage.productNameCellOf(orderNumber), isVisible()),
    Ensure.that(
      Question.about(
        d`the product daily BOM "${orderNumber}" shows in the list`,
        async (actor) =>
          asOneLine(
            await actor.answer(
              Text.of(BomReportsPage.productNameCellOf(orderNumber)),
            ),
          ),
      ),
      equals(productName),
    ),
    ExportDailyBomReportList.usingFormat('هر آنالیز روزانه یک ردیف'),
    Ensure.that(
      TheExportedCellsOfTheRowWhere('شماره سفارش', orderNumber, ['نام محصول']),
      equals([productName]),
    ),
  );
