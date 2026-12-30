import {
  Answerable,
  AnswersQuestions,
  d,
  Interaction,
  Task,
  UsesAbilities,
} from '@serenity-js/core';
import { Ensure, equals, isPresent } from '@serenity-js/assertions';
import { Click, Enter, isVisible, PageElement } from '@serenity-js/web';
import { ChooseFromSelect } from '../common/choose-from-select';
import {
  theDialogWasNotAnswered,
  theOpenDialogShowsAnAlert,
} from '../common/dialog-answer';
import { hasVanished, isGone } from '../common/is-gone';
import { PickJalaliDateTime } from '../common/pick-jalali-date-time';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { LocatePage } from '../maintenance-management/maintenance-pages';
import { ShiftProgramsPage } from '../ui/shift-programs-page';
import { Shift } from './shift-program-details';

/**
 * The browser half of «برنامه شیفت»: finding the page and a day on it, filling a day's shift rows,
 * and waiting for a dialog's answer.
 */

export const LocateShiftProgramsPage = (): Task =>
  LocatePage(
    '#actor locates the shift programs page',
    '/shift-programs',
    ShiftProgramsPage.heading(),
  );

/** Any day, however far: the sheet opens on the current week, and the date field turns it. */
export const LocateShiftDay = (date: string): Task =>
  Task.where(
    d`#actor locates the shift day ${date}`,
    LocateShiftProgramsPage(),
    PickJalaliDateTime.dateOf(date).in(ShiftProgramsPage.goToDateField()),
    WaitUntil(ShiftProgramsPage.correctButtonOf(date), isPresent()),
  );

const PRESET_NAMES = ['صبح', 'عصر', 'شب', 'تعطیل'];
const CUSTOM_NAME = 'نام دلخواه';

const hasCustomName = ({ name }: Shift): boolean =>
  !PRESET_NAMES.includes(name);

/** `customNames` is how many rows have a «نام دلخواه» once this one does: an earlier row's field
 * would otherwise pass for it until its own is drawn. */
const NameTheLastShift = (
  scope: Answerable<PageElement>,
  shift: Shift,
  customNames: number,
) => {
  const select = ShiftProgramsPage.shiftNameSelectsIn(scope).last();
  if (!hasCustomName(shift)) {
    return [ChooseFromSelect(select, shift.name)];
  }
  const fields = ShiftProgramsPage.customNameFieldsIn(scope);
  return [
    ChooseFromSelect(select, CUSTOM_NAME),
    WaitUntil(fields.count(), equals(customNames)),
    Enter.theValue(shift.name).into(fields.last()),
  ];
};

/** Adds the last of `shifts` below the others: a new row comes last, so its fields are the last of
 * each name. */
const AddTheLastOf = (
  scope: Answerable<PageElement>,
  shifts: Shift[],
): Task => {
  const shift = shifts[shifts.length - 1];
  const { name, from, to } = shift;
  return Task.where(
    d`#actor adds the shift ${name} from ${from} to ${to}`,
    Click.on(ShiftProgramsPage.addShiftButtonIn(scope)),
    WaitUntil(
      ShiftProgramsPage.shiftNameSelectsIn(scope).count(),
      equals(shifts.length),
    ),
    ...NameTheLastShift(scope, shift, shifts.filter(hasCustomName).length),
    Enter.theValue(from).into(ShiftProgramsPage.fromFieldsIn(scope).last()),
    Enter.theValue(to).into(ShiftProgramsPage.toFieldsIn(scope).last()),
  );
};

const RemoveEveryShift = (scope: Answerable<PageElement>): Interaction =>
  Interaction.where('#actor removes every shift row', async (actor) => {
    const buttons = ShiftProgramsPage.removeShiftButtonsIn(scope);
    for (let left = await actor.answer(buttons.count()); left > 0; left -= 1) {
      await Click.on(buttons.first()).performAs(actor);
      await WaitUntil(buttons.count(), equals(left - 1)).performAs(actor);
    }
  });

/** Leaves `scope`, a day of the cycle or the correction dialog, with exactly `shifts`. */
export const EnterTheShifts = (
  scope: Answerable<PageElement>,
  shifts: Shift[],
): Task =>
  Task.where(
    d`#actor enters ${shifts.length} shifts`,
    WaitUntil(ShiftProgramsPage.addShiftButtonIn(scope), isPresent()),
    RemoveEveryShift(scope),
    ...shifts.map((_shift, index) =>
      AddTheLastOf(scope, shifts.slice(0, index + 1)),
    ),
  );

const theDialogHasAnswered = async (
  actor: AnswersQuestions & UsesAbilities,
): Promise<boolean> =>
  (await hasVanished(actor, ShiftProgramsPage.dialog())) ||
  (await actor.answer(ShiftProgramsPage.fieldErrors().count())) > 0 ||
  theOpenDialogShowsAnAlert(actor);

/** Clicks and waits for the answer, accepted or refused; throws when none came within 5 s. */
export const SubmitTheShiftDialog = (
  submitButton: Answerable<PageElement> = ShiftProgramsPage.submitButton(),
): Task =>
  Task.where(
    '#actor submits the shift dialog',
    WaitUntil(submitButton, isVisible()),
    Click.on(submitButton),
    Interaction.where(
      '#actor waits for the shift dialog to be answered',
      async (actor) => {
        const deadline = Date.now() + 5_000;
        do {
          if (await theDialogHasAnswered(actor)) {
            return;
          }
          await new Promise((resolve) =>
            setTimeout(resolve, POLLING_INTERVAL_MS),
          );
        } while (Date.now() < deadline);
        throw theDialogWasNotAnswered('shift dialog');
      },
    ),
  );

/** The dialog closed: the change was accepted. For the steps that are not attempts. */
export const EnsureTheChangeWasAccepted = (): Task =>
  Task.where(
    '#actor ensures the shift dialog accepted the change',
    Ensure.that(ShiftProgramsPage.dialog(), isGone()),
  );
