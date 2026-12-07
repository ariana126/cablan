import {
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { WaitUntil } from '../common/polling';
import {
  Ensure,
  equals,
  isGreaterThan,
  isPresent,
} from '@serenity-js/assertions';
import { withLatinDigits } from '../common/persian-digits';
import { Click, isVisible, Text } from '@serenity-js/web';
import { StandardBomReportsPage } from '../ui/standard-bom-reports-page';
import { ViewStandardBomReportList } from './standard-bom-report-list';

/**
 * The standard-BOM half of the shared "جزئیات یک آنالیز [روزانه|استاندارد]" assertions
 * (`step-definitions/bom-reporting/common.steps.ts` dispatches on
 * `screenplay/common/report-context.ts`'s `currentReportKind()` to reach these).
 *
 * Mirrors `screenplay/bom-reporting/bom-report-details.ts`, but opens details by MI code
 * (the standard BOM's own business identifier) rather than by the daily BOM's order number —
 * the standard BOM is what the report is about, so its MI code is the only stable per-row
 * identity the report table carries.
 */

export interface ComponentDetailRow {
  componentName: string;
  materialName: string;
  weight: string;
}

/**
 * "سینا جزئیات آنالیز استاندارد با کد MI «...» را باز می کند" — locates the (unfiltered) report
 * page itself, then opens the read-only detail dialog for the given MI code. Like the daily BOM
 * equivalent, the detail button's own presence is waited on explicitly (by presence rather than
 * `isVisible()`) before clicking — see `bom-report-details.ts#OpenBomReportDetails` for the full
 * reasoning around horizontally-clipped buttons inside the table's own scroll container.
 */
export const OpenStandardBomReportDetails = (miCode: string): Task =>
  Task.where(
    d`#actor opens the standard BOM report details for "${miCode}"`,
    ViewStandardBomReportList.unfiltered(),
    WaitUntil(StandardBomReportsPage.detailButton(miCode), isPresent()),
    Click.on(StandardBomReportsPage.detailButton(miCode)),
    WaitUntil(StandardBomReportsPage.detailStandardLength(), isVisible()),
  );

const TheComponentDetailRows = (): QuestionAdapter<ComponentDetailRow[]> =>
  Question.about(
    'the detail dialog’s component/material rows',
    async (actor) => {
      const componentNames = await actor.answer(
        Text.ofAll(StandardBomReportsPage.detailComponentNameCells()),
      );
      const materialNames = await actor.answer(
        Text.ofAll(StandardBomReportsPage.detailMaterialNameCells()),
      );
      const weights = await actor.answer(
        Text.ofAll(StandardBomReportsPage.detailWeightCells()),
      );
      return componentNames.map((componentName, index) => ({
        componentName,
        materialName: materialNames[index],
        weight: weights[index],
      }));
    },
  );

/** "جزئیات اجزا و مواد اولیه به صورت زیر نمایش داده شود" */
export const EnsureComponentDetailRowsAreExactly = (
  expected: ComponentDetailRow[],
): Task =>
  Task.where(
    '#actor ensures the component/material detail rows are exactly as expected',
    Ensure.that(TheComponentDetailRows(), equals(expected)),
  );

/** "متراژ استاندارد «...» نمایش داده شود" */
export const EnsureStandardLengthShown = (value: string): Task =>
  Task.where(
    d`#actor ensures standard length "${value}" is shown`,
    Ensure.that(
      Text.of(StandardBomReportsPage.detailStandardLength()),
      equals(value),
    ),
  );

/** "توضیحات «...» نمایش داده شود" */
export const EnsureDescriptionShown = (value: string): Task =>
  Task.where(
    d`#actor ensures description "${value}" is shown`,
    Ensure.that(
      Text.of(StandardBomReportsPage.detailDescription()),
      equals(value),
    ),
  );

/** "جمع وزن مواد اولیه «...» نمایش داده شود" */
export const EnsureTotalWeightShown = (value: string): Task =>
  Task.where(
    d`#actor ensures total weight "${value}" is shown`,
    Ensure.that(
      Text.of(StandardBomReportsPage.detailTotalWeight()),
      equals(value),
    ),
  );

/**
 * «{actor} جزئیات آنالیز استاندارد قبلی روش تولید «…» را باز می کند» (MI, plan
 * `2026-12-07-manufacturing-information.md`): the report row of that MI code whose «جاری» reads
 * «خیر» — the MI's several standard BOMs share an MI code, so the detail button is reached through
 * its row.
 */
export const OpenThePreviousStandardBomReportDetailsOf = (
  miCode: string,
): Task =>
  Task.where(
    d`#actor opens the report details of the previous standard BOM of MI "${miCode}"`,
    ViewStandardBomReportList.unfiltered(),
    WaitUntil(StandardBomReportsPage.rows().count(), isGreaterThan(0)),
    Interaction.where(
      d`#actor clicks the detail button of the previous standard BOM of "${miCode}"`,
      async (actor) => {
        for (const row of await actor.answer(StandardBomReportsPage.rows())) {
          const code = withLatinDigits(
            (
              await actor.answer(
                Text.of(StandardBomReportsPage.miCodeCellOfRow().of(row)),
              )
            ).trim(),
          );
          const current = (
            await actor.answer(
              Text.of(StandardBomReportsPage.currentCellOfRow().of(row)),
            )
          ).trim();
          if (code === withLatinDigits(miCode) && current === 'خیر') {
            await Click.on(
              StandardBomReportsPage.detailButtonOfRow().of(row),
            ).performAs(actor);
            return;
          }
        }
        throw new Error(
          `The report shows no previous standard BOM of MI "${miCode}".`,
        );
      },
    ),
    WaitUntil(StandardBomReportsPage.detailStandardLength(), isVisible()),
  );

/** «وزن مواد اولیه «…» جز «…» در جزئیات «…» نمایش داده شود». */
export const EnsureTheDetailWeightIs = (
  componentName: string,
  materialName: string,
  weight: string,
): Task =>
  Task.where(
    d`#actor ensures the details show ${weight} for "${materialName}" of "${componentName}"`,
    Ensure.that(
      Question.about(
        d`the weights the details show for "${materialName}" of "${componentName}"`,
        async (actor) =>
          (await actor.answer(TheComponentDetailRows()))
            .filter(
              (row) =>
                row.componentName.trim() === componentName &&
                row.materialName.trim() === materialName,
            )
            .map((row) => withLatinDigits(row.weight.trim())),
      ),
      equals([weight]),
    ),
  );
