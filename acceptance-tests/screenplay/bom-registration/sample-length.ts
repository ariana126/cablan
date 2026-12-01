import {
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { Ensure, equals, isLessThan, isPresent } from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { Click, Enter } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { ROUTINE_EDIT_REASON } from '../common/edit-reason';
import { BomsPage } from '../ui/boms-page';
import { WaitForTheBomFormToBeAnswered } from './bom-form';
import { NewBomDetails, theLastRegisteredBom } from './bom-details';
import {
  RegisterBom,
  RegisterBomAndRememberIt,
  RegisterLegacyBomAndRememberIt,
} from './register-bom';
import { RememberTheBomRegisteredWithOrderNumber } from './bom-preview';
import { TheBomList, ViewBomList } from './view-bom-list';
import { EditBom } from './edit-bom';
import {
  NewComponentInProduct,
  freshMaterialInComponent,
} from './product-details';
import {
  focusOnTheDailyBom,
  theOrderNumberOfThatDailyBom,
} from '../bom-analyzing/daily-bom-approval';
import { ThatDailyBomAsTheSystemHoldsIt } from '../bom-analyzing/daily-bom-edit-details';

/**
 * Domain layer for the sample length (issue #143, design
 * `docs/superpowers/specs/2026-12-01-sample-length-design.md`): the QC inspector types the length
 * of the sample in whole centimetres and the weights measured on it, and the system stores each
 * material's **per-metre** weight — sample weight × 100 ÷ length, rounded half-up to two decimals.
 * Only the length is kept with the daily BOM; later edits change the per-metre weights directly,
 * and correcting the length rescales them in proportion. Daily BOMs registered before keep none.
 *
 * **Which door.** Every active registration and edit goes through the `/boms` form
 * (`RegisterBom.using`, `EditBom.using`): the length is typed into «طول نمونه (سانتی‌متر)» and an
 * invalid one is told on that field («پیغام خطای طول نمونه نامعتبر», read off its `mat-error`).
 * Passive preconditions post `POST boms` (or, for the carry-over, the test-only
 * `POST testing/boms/legacy-daily-boms`, which stores the weights verbatim and no length); «امکان
 * ثبت طول نمونه راه اندازی می شود» re-applies the migrations. Facts are read over the API: the
 * new daily BOM from `GET boms` by its order number, "آن آنالیز روزانه" from `GET boms/:id` as the
 * System Admin (`daily-bom-edit-details.ts#ThatDailyBomAsTheSystemHoldsIt`).
 *
 * Every registration here brings its daily BOM into focus (`daily-bom-approval.ts`), so the shared
 * «وزن مواد اولیه … جز … آن آنالیز روزانه … باشد» (daily-bom-edit-details.steps.ts) reads it.
 *
 * Every other registration in the suite sends — or types — a sample length of
 * `bom-details.ts#DEFAULT_SAMPLE_LENGTH_CM` (100 cm), so its sample weights are its per-metre ones.
 */

/** A component/material line, as the Gherkin names it: «مواد اولیه "X" جز "Y"». */
export interface NamedLine {
  componentName: string;
  materialName: string;
}

/** A line with a weight in grams. */
export interface WeighedLine extends NamedLine {
  weight: number;
}

const NAMED_LINE = /مواد اولیه "([^"]+)" جز "([^"]+)"/g;

/** The lines the current scenario names — read off the pickle by the step file's `Before` hook. */
let linesNamedInTheScenario: NamedLine[] = [];

/**
 * Notes every «مواد اولیه "X" جز "Y"» the scenario's steps name. registring-bom's background
 * registers the standard BOM («آنالیز استانداردی با کد MI "0001" …») before any step can say
 * which lines it holds, yet issue #143's examples weigh its «مسی» in «مغزی». Read ahead, the
 * background composes its fresh product of exactly those lines — the same look-ahead exporting-bom
 * uses for its weight totals.
 */
export const noteTheLinesNamedIn = (stepTexts: string[]): void => {
  const lines: NamedLine[] = [];
  for (const text of stepTexts) {
    for (const [, materialName, componentName] of text.matchAll(NAMED_LINE)) {
      if (
        !lines.some(
          (line) =>
            line.componentName === componentName &&
            line.materialName === materialName,
        )
      ) {
        lines.push({ componentName, materialName });
      }
    }
  }
  linesNamedInTheScenario = lines;
};

/** The composition the background's fresh product takes: the lines the scenario names, grouped
 * by component — or `undefined` when it names none, leaving the product's composition fresh. */
export const theCompositionTheScenarioNames = ():
  NewComponentInProduct[] | undefined => {
  if (linesNamedInTheScenario.length === 0) {
    return undefined;
  }
  const componentNames = [
    ...new Set(linesNamedInTheScenario.map((line) => line.componentName)),
  ];
  return componentNames.map((name) => ({
    name,
    materials: linesNamedInTheScenario
      .filter((line) => line.componentName === name)
      .map((line) => freshMaterialInComponent({ name: line.materialName })),
  }));
};

/** A weight lookup for a registration: the named lines' weights, a fresh one for any other line. */
export const weightsOf =
  (lines: WeighedLine[], otherwise: () => number) =>
  (componentName: string, materialName: string): number =>
    lines.find(
      (line) =>
        line.componentName === componentName &&
        line.materialName === materialName,
    )?.weight ?? otherwise();

const FocusOnTheLastRegisteredDailyBom = (): Interaction =>
  Interaction.where('#actor keeps the daily BOM just registered in focus', () =>
    focusOnTheDailyBom(theLastRegisteredBom()),
  );

export const RegisterDailyBomWithSample = {
  /**
   * «… آنالیز روزانه (زیر را / جدیدی) … با طول نمونه "N" سانتی متر … ثبت می کند» — the `/boms`
   * form, the length typed, each line's sample weight from `sampleWeightFor`; then the daily BOM
   * is read back by its order number and brought into focus. The order must be defined with the
   * MI code already. Leaves the preview open.
   */
  using: (
    standardBom: { id: string; miCode: string },
    details: NewBomDetails,
    sampleWeightFor: (componentName: string, materialName: string) => number,
  ): Task =>
    Task.where(
      d`#actor registers a daily BOM for MI code "${standardBom.miCode}" from a ${details.sampleLength} cm sample`,
      RegisterBom.using(standardBom, details, sampleWeightFor),
      RememberTheBomRegisteredWithOrderNumber(
        standardBom.miCode,
        details.orderNumber,
      ),
      FocusOnTheLastRegisteredDailyBom(),
    ),

  /** «اینکه آنالیز روزانه ای برای کد MI … با طول نمونه "N" سانتی متر (و وزن نمونه …) … ثبت شده
   * باشد» — `POST boms`, remembered and brought into focus. */
  viaApiUsing: (
    standardBom: { id: string; miCode: string },
    sampleLength: number,
    sampleWeightFor?: (componentName: string, materialName: string) => number,
  ): Task =>
    Task.where(
      d`#actor has registered a daily BOM for MI code "${standardBom.miCode}" from a ${sampleLength} cm sample (via API)`,
      RegisterBomAndRememberIt(standardBom, { sampleLength }, sampleWeightFor),
      FocusOnTheLastRegisteredDailyBom(),
    ),
};

/** «پیش از امکان ثبت طول نمونه، آنالیز روزانه ای با شماره سفارش … و وزن … ثبت شده باشد» — a daily
 * BOM as it was registered before the sample length: no length, the weights stored as given. */
export const RegisterDailyBomFromBeforeTheSampleLength = (
  standardBom: { id: string; miCode: string },
  orderNumber: string,
  weightFor: (componentName: string, materialName: string) => number,
): Task =>
  Task.where(
    d`#actor has registered daily BOM "${orderNumber}" before the sample length existed`,
    RegisterLegacyBomAndRememberIt(standardBom, { orderNumber }, weightFor),
    FocusOnTheLastRegisteredDailyBom(),
  );

/**
 * «امکان ثبت طول نمونه راه اندازی می شود» — the carry-over is the migration that adds the sample
 * length, leaving every existing daily BOM without one. The suite migrated the test stack in its
 * `BeforeAll`; applying the migrations again is idempotent, and is the only public door to "the
 * capability being set up" (as issue #141's `product-naming.ts#SetUpManualNaming`).
 */
export const SetUpTheSampleLength = (): Task =>
  Task.where(
    '#actor sets the sample length up',
    Send.a(PostRequest.to('testing/migrations')),
    Ensure.that(LastResponse.status(), isLessThan(300)),
  );

/**
 * «اما طول نمونه را خالی / صفر / "…" میگذارد» — the open daily-BOM form (a registration's or a
 * re-sample's: the same dialog, the same submit) gets `value` as its sample length, and is
 * submitted.
 */
export const SubmitTheBomFormWithSampleLength = (value: string): Task =>
  Task.where(
    d`#actor submits the daily BOM form with sample length "${value}"`,
    Enter.theValue(value).into(BomsPage.sampleLengthField()),
    Click.on(BomsPage.submitButton()),
    WaitForTheBomFormToBeAnswered(),
  );

/** «پیغام خطای طول نمونه نامعتبر نشان داده شود» — the error on the form's sample length field.
 * By presence: a scrolled `mat-dialog-content` can hide a rendered error from `isVisible`. */
export const EnsureInvalidSampleLengthErrorShown = (): Task =>
  Task.where(
    '#actor ensures the invalid-sample-length error was shown',
    WaitUntil(BomsPage.sampleLengthError(), isPresent()),
  );

/** «… طول نمونه آن را پاک می کند» — the edit form of the daily BOM a precondition registered,
 * its sample length cleared, submitted. */
export const AttemptToClearTheSampleLength = (): Task => {
  const { orderNumber } = theLastRegisteredBom();
  return Task.where(
    d`#actor attempts to clear the sample length of daily BOM "${orderNumber}"`,
    EditBom.using(orderNumber, { sampleLengthTyped: '' }, ROUTINE_EDIT_REASON),
  );
};

/** «… طول نمونه آن آنالیز روزانه را با دلیل «…» به «N» سانتی متر تغییر می دهد» — the `/boms` edit
 * form: the length changed (the form rescales the per-metre weights on screen), the reason,
 * submitted. */
export const ChangeTheSampleLengthOfThatDailyBom = (
  sampleLength: string,
  reason: string,
): Task => {
  const orderNumber = theOrderNumberOfThatDailyBom();
  return Task.where(
    d`#actor changes the sample length of daily BOM "${orderNumber}" to ${sampleLength} cm because "${reason}"`,
    EditBom.using(orderNumber, { sampleLengthTyped: sampleLength }, reason),
  );
};

/** «طول نمونه آن آنالیز روزانه «N» سانتی متر باشد / باقی بماند» and «طول نمونه ای برای آن آنالیز
 * روزانه ثبت نشده باشد» (`null`) — `GET boms/:id`, read by the System Admin. */
export const EnsureSampleLengthOfThatDailyBomIs = (
  expected: number | null,
): Task =>
  Task.where(
    d`#actor ensures the sample length of that daily BOM is ${expected ?? 'not recorded'}`,
    Ensure.that(
      ThatDailyBomAsTheSystemHoldsIt(
        'the sample length of that daily BOM',
        (body) => (body.sampleLength as number | null | undefined) ?? null,
      ),
      equals<number | null>(expected),
    ),
  );

/** The sample length and the named lines' weights of the daily BOM with `orderNumber`, as the last
 * `ViewBomList()` reported them. */
const TheSampleLengthAndWeightsOf = (
  orderNumber: string,
  lines: NamedLine[],
): QuestionAdapter<{
  sampleLength: number | null;
  lines: (NamedLine & { weight: number | null })[];
}> =>
  Question.about(
    `the sample length and weights of daily BOM "${orderNumber}"`,
    async (actor) => {
      const matching = (await actor.answer(TheBomList())).filter(
        (bom) => bom.orderNumber === orderNumber,
      );
      if (matching.length !== 1) {
        throw new Error(
          `Expected exactly one daily BOM with order number "${orderNumber}", found ${matching.length}.`,
        );
      }
      const [bom] = matching;
      return {
        sampleLength: bom.sampleLength ?? null,
        lines: lines.map(({ componentName, materialName }) => ({
          componentName,
          materialName,
          weight:
            bom.components
              .find((component) => component.name === componentName)
              ?.materials.find((material) => material.name === materialName)
              ?.weight ?? null,
        })),
      };
    },
  );

/** «آنالیز روزانه جدیدی با طول نمونه «N» سانتی متر و وزن مواد اولیه زیر ثبت شده باشد» — the daily
 * BOM the actor just registered (found by the order number attempted) holds that length and, line
 * by line, those per-metre weights. */
export const EnsureTheNewDailyBomWasRegisteredWith = (
  orderNumber: string,
  sampleLength: number,
  lines: WeighedLine[],
): Task =>
  Task.where(
    d`#actor ensures daily BOM "${orderNumber}" was registered with a ${sampleLength} cm sample and per-metre weights ${lines}`,
    ViewBomList(),
    Ensure.that(
      TheSampleLengthAndWeightsOf(orderNumber, lines),
      equals<{
        sampleLength: number | null;
        lines: (NamedLine & { weight: number | null })[];
      }>({ sampleLength, lines }),
    ),
  );
