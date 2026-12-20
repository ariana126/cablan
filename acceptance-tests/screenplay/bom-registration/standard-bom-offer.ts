import { d, Question, Task } from '@serenity-js/core';
import {
  Ensure,
  equals,
  includes,
  isPresent,
  not,
} from '@serenity-js/assertions';
import { Click, Enter, isVisible, Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { StandardBomsPage } from '../ui/standard-boms-page';
import {
  FillInTheStandardWeightsOfTheMi,
  SelectOption,
  WaitForTheStandardBomFormToBeAnswered,
} from './standard-bom-form';

/**
 * The standard BOM form opened for one MI — from the MI's offer after it was registered, its row's
 * «تعریف آنالیز استاندارد», or «تعریف آنالیز مشابه»: the MI shown as text, its composition read-only
 * with a weight per material (plan `2026-12-07-manufacturing-information.md`).
 */

const asRead = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** «فرم ثبت آنالیز استاندارد برای روش تولید «…» باز شود» — the registration form, showing that MI. */
export const EnsureTheStandardBomFormIsOpenForMi = (miCode: string): Task =>
  Task.where(
    d`#actor ensures the new standard BOM form is open for MI "${miCode}"`,
    WaitUntil(StandardBomsPage.newStandardBomFormHeading(), isVisible()),
    WaitUntil(StandardBomsPage.lockedMi(), isVisible()),
    Ensure.that(
      Question.about('the MI the standard BOM form shows', async (actor) =>
        asRead(await actor.answer(Text.of(StandardBomsPage.lockedMi()))),
      ),
      includes(`روش تولید (MI): ${miCode}`),
    ),
  );

/** «روش تولید آن فرم قابل تغییر نباشد» — shown as text, no MI picker. */
export const EnsureTheMiOfTheStandardBomFormIsLocked = (): Task =>
  Task.where(
    '#actor ensures the MI of the standard BOM form is locked',
    WaitUntil(StandardBomsPage.lockedMi(), isVisible()),
    Ensure.that(StandardBomsPage.miSelect(), not(isPresent())),
  );

/** «اجزا و مواد اولیه آن فرم قابل تغییر نباشند» — no picker, add or remove button for either. */
export const EnsureTheCompositionOfTheStandardBomFormIsLocked = (): Task =>
  Task.where(
    '#actor ensures the composition of the standard BOM form is locked',
    Ensure.that(StandardBomsPage.compositionEditors().count(), equals(0)),
  );

/**
 * «در آن فرم وزن استاندارد مواد اولیه «…» جز «…» را «…» وارد و ثبت می کند» — the open form, locked to
 * `miCode`: «فعال», the named weight, a fresh weight for every other line, then «ثبت آنالیز».
 */
export const RegisterStandardBomInTheOpenForm = (
  miCode: string,
  line?: { componentName: string; materialName: string; weight: number },
): Task =>
  Task.where(
    d`#actor registers a standard BOM for MI "${miCode}" in the open form`,
    SelectOption(StandardBomsPage.activeToggle(), 'فعال'),
    FillInTheStandardWeightsOfTheMi(miCode),
    ...(line === undefined
      ? []
      : [
          Enter.theValue(String(line.weight)).into(
            StandardBomsPage.weightField(line.materialName),
          ),
        ]),
    Click.on(StandardBomsPage.submitButton()),
    WaitForTheStandardBomFormToBeAnswered(),
    WaitUntil(StandardBomsPage.newStandardBomFormHeading(), isGone()),
  );

/** «بدون ذخیره از فرم ثبت آنالیز استاندارد انصراف می دهد» — «انصراف», then the form is gone. */
export const CancelTheStandardBomForm = (): Task =>
  Task.where(
    '#actor cancels the standard BOM form without saving',
    WaitUntil(StandardBomsPage.cancelButton(), isVisible()),
    Click.on(StandardBomsPage.cancelButton()),
    WaitUntil(StandardBomsPage.newStandardBomFormHeading(), isGone()),
  );
