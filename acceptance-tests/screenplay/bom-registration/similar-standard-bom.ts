import {
  AnswersQuestions,
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { Ensure, equals, not } from '@serenity-js/assertions';
import { Click, Enter, isVisible, Text, Value } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { ChooseRowAction } from '../common/row-actions';
import { readAsTheSystemAdmin } from '../common/observer';
import { taskDependingOn } from '../common/task-depending-on';
import { StandardBomsPage } from '../ui/standard-boms-page';
import {
  LocateStandardBomsPage,
  WaitForTheStandardBomFormToBeAnswered,
} from './standard-bom-form';
import { StandardBomSummary } from './view-standard-bom-list';
import {
  readTheStandardBomOfMi,
  theStandardBomWithMiCodeIn,
} from './standard-boms-of-mi';
import { theStandardBomNotedBeforeTheAttempt } from './record-dependencies';

/**
 * Issue #133 — «تعریف آنالیز مشابه», moved under the MI (plan `2026-12-07-manufacturing-
 * information.md`): a `/standard-boms` row's menu item opens the new standard BOM form **for the
 * same MI** (shown locked, as `StandardBomsPage.lockedMi`) filled from the source — active flag,
 * description and every standard weight. Saving registers a new standard BOM of that MI, which
 * becomes its current one; the source stays, as its previous one.
 *
 * Every action here is the browser's; the source is noted over the API beforehand (by the step, as
 * یاشار — `record-dependencies.ts#NoteTheStandardBom`), and the facts are read over the API.
 */

// ---------------------------------------------------------------------------------------------
// The form

/** «… تعریف آنالیز مشابه «…» را انتخاب می کند» — the source row's menu item, then the new
 * standard BOM form it opens (waited for by its heading). */
export const OpenTheSimilarStandardBomFormOf = (sourceMiCode: string): Task =>
  Task.where(
    d`#actor opens the similar standard BOM form of "${sourceMiCode}"`,
    LocateStandardBomsPage(),
    ChooseRowAction(sourceMiCode, 'create-similar-standard-bom'),
    WaitUntil(StandardBomsPage.newStandardBomFormHeading(), isVisible()),
  );

/** What a standard BOM form opened for an MI shows. Weights as numbers, so «105» and «105.0» are
 * one value. */
interface StandardBomFormValues {
  mi: string;
  active: string;
  description: string;
  weights: Array<{ material: string; weight: number }>;
}

const ACTIVE_LABEL = { true: 'فعال', false: 'غیرفعال' } as const;

const theFormValuesOf = (
  source: StandardBomSummary,
  miCode: string,
): StandardBomFormValues => ({
  mi: miCode,
  active: ACTIVE_LABEL[`${source.active}`],
  description: source.description ?? '',
  weights: source.components.flatMap((component) =>
    component.materials.map((material) => ({
      material: material.name,
      weight: Number(material.weight),
    })),
  ),
});

/** The values the source standard BOM should fill the form with, read over the API as یاشار. */
const TheValuesOfStandardBom = (
  sourceMiCode: string,
  miCode: string,
): QuestionAdapter<StandardBomFormValues> =>
  Question.about(
    d`the form values of standard BOM "${sourceMiCode}"`,
    async () => {
      const source = theStandardBomWithMiCodeIn(
        await readAsTheSystemAdmin<StandardBomSummary[]>('standard-boms'),
        sourceMiCode,
      );
      if (!source) {
        throw new Error(`No standard BOM "${sourceMiCode}" is registered.`);
      }
      return theFormValuesOf(source, miCode);
    },
  );

/** What the open standard BOM form shows; the MI as the MI code its locked label opens with. */
const theValuesOfTheOpenStandardBomForm = async (
  actor: AnswersQuestions,
  miCode: string,
  materials: string[],
): Promise<StandardBomFormValues> => {
  const weights: StandardBomFormValues['weights'] = [];
  for (const material of materials) {
    weights.push({
      material,
      weight: Number(
        await actor.answer(Value.of(StandardBomsPage.weightField(material))),
      ),
    });
  }
  const lockedMi = (await actor.answer(Text.of(StandardBomsPage.lockedMi())))
    .replace(/\s+/g, ' ')
    .trim();
  return {
    mi: lockedMi.includes(miCode) ? miCode : lockedMi,
    active: (
      await actor.answer(Text.of(StandardBomsPage.activeToggle()))
    ).trim(),
    description: await actor.answer(
      Value.of(StandardBomsPage.descriptionField()),
    ),
    weights,
  };
};

/**
 * «فرم ثبت آنالیز استاندارد جدید برای روش تولید «…» با اطلاعات آنالیز استاندارد «…» باز شود» —
 * the registration form, locked to that MI, its active flag, description and each material's
 * standard weight holding the source's value.
 */
export const EnsureTheNewStandardBomFormShowsStandardBom = (
  miCode: string,
  sourceMiCode: string,
): Task =>
  taskDependingOn(
    `#actor ensures the new standard BOM form for MI "${miCode}" shows standard BOM "${sourceMiCode}"`,
    TheValuesOfStandardBom(sourceMiCode, miCode),
    (expected) => {
      const shown = Question.about(
        'what the open standard BOM form shows',
        (actor) =>
          theValuesOfTheOpenStandardBomForm(
            actor,
            miCode,
            expected.weights.map((line) => line.material),
          ),
      );
      return [
        WaitUntil(StandardBomsPage.newStandardBomFormHeading(), isVisible()),
        WaitUntil(shown, equals(expected)),
        Ensure.that(shown, equals(expected)),
      ];
    },
  );

/** One weight a similar standard BOM is saved with. */
export interface SimilarStandardWeight {
  componentName: string;
  materialName: string;
  weight: string;
}

/**
 * «… آنالیز مشابه «…» را با وزن استاندارد مواد اولیه «…» جز «…» برابر «…» ثبت می کند» — the form
 * opened and filled from the source (waited for, so the fill does not overwrite what is typed),
 * that weight typed over, saved; a saved form closes.
 */
export const RegisterSimilarStandardBom = (
  sourceMiCode: string,
  line: SimilarStandardWeight,
): Task =>
  Task.where(
    d`#actor registers a standard BOM similar to "${sourceMiCode}" with ${line}`,
    OpenTheSimilarStandardBomFormOf(sourceMiCode),
    WaitUntil(
      Value.of(StandardBomsPage.weightField(line.materialName)),
      not(equals('')),
    ),
    Enter.theValue(line.weight).into(
      StandardBomsPage.weightField(line.materialName),
    ),
    Click.on(StandardBomsPage.submitButton()),
    WaitForTheStandardBomFormToBeAnswered(),
    WaitUntil(StandardBomsPage.newStandardBomFormHeading(), isGone()),
  );

// ---------------------------------------------------------------------------------------------
// Facts

/** A standard BOM as «بدون تغییر» means it — everything but whether it is still current. */
const withoutCurrency = ({
  isCurrent: _isCurrent,
  ...rest
}: StandardBomSummary) => rest;

/**
 * «آنالیز استاندارد قبلی روش تولید «…» بدون تغییر در سیستم ثبت شده باشد» — the source, noted
 * before the action, is now the MI's previous standard BOM, otherwise exactly as it was.
 */
export const EnsureThePreviousStandardBomIsAsNoted = (miCode: string) =>
  Interaction.where(
    d`#actor ensures the previous standard BOM of MI "${miCode}" is as noted`,
    async (actor) => {
      const previous = await readTheStandardBomOfMi(actor, miCode, 'previous');
      await Ensure.that(
        withoutCurrency(previous),
        equals(withoutCurrency(theStandardBomNotedBeforeTheAttempt())),
      ).performAs(actor);
    },
  );
