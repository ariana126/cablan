import { escapedForARegExp } from '../common/text-patterns';
import { Answerable, d, Interaction, notes, Task } from '@serenity-js/core';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { isGreaterThan } from '@serenity-js/assertions';
import {
  By,
  Click,
  Enter,
  isVisible,
  Navigate,
  PageElement,
} from '@serenity-js/web';
import { StandardBomsPage } from '../ui/standard-boms-page';
import { ChooseRowAction } from '../common/row-actions';
import { AuthNotes, LogIn } from '../common/login';
import { ChooseFromSearchableSelect } from '../common/searchable-select';
import { PersonaCredentialsNotes } from '../common/personas';
import { readTheMiWithCode } from './manufacturing-instruction-records';
import { freshWeightInGrams } from './standard-bom-details';
import {
  theDialogWasNotAnswered,
  theOpenDialogShowsAnAlert,
} from '../common/dialog-answer';

/**
 * Establishes a real browser session before the standard BOMs page is ever navigated to — mirrors
 * `screenplay/bom-registration/materials-form.ts#EstablishBrowserSession`; see that module's comment
 * for the full reasoning.
 */
const EstablishBrowserSession = (): Task =>
  Task.where(
    '#actor establishes a browser session for the standard BOMs UI',
    LogIn.using(
      notes<AuthNotes>().get('username'),
      notes<PersonaCredentialsNotes>().get('password'),
    ),
  );

/** The "locate task" every UI-driving standard BOM task below starts from. */
export const LocateStandardBomsPage = (): Task =>
  Task.where(
    '#actor locates the standard BOMs page',
    EstablishBrowserSession(),
    Navigate.to('/standard-boms'),
    WaitUntil(StandardBomsPage.heading(), isVisible()),
  );

export const OpenNewStandardBomForm = (): Task =>
  Task.where(
    '#actor opens the new standard BOM form',
    LocateStandardBomsPage(),
    Click.on(StandardBomsPage.addButton()),
    WaitUntil(StandardBomsPage.newStandardBomFormHeading(), isVisible()),
  );

export const OpenEditStandardBomForm = (currentMiCode: string): Task =>
  Task.where(
    d`#actor opens the edit form for standard BOM "${currentMiCode}"`,
    LocateStandardBomsPage(),
    ChooseRowAction(currentMiCode, 'edit'),
    WaitUntil(StandardBomsPage.submitButton(), isVisible()),
  );

export const OpenDeleteConfirmation = (miCode: string): Task =>
  Task.where(
    d`#actor opens the delete confirmation for standard BOM "${miCode}"`,
    LocateStandardBomsPage(),
    ChooseRowAction(miCode, 'delete'),
    WaitUntil(StandardBomsPage.confirmDeleteButton(), isVisible()),
  );

/**
 * Submitting a form means clicking *and* waiting for the answer (this suite's waiting convention):
 * polls until either the dialog has closed — its «ثبت آنالیز» button is no longer visible, meaning
 * the request succeeded (since the MI, the form has no MI code field to watch) — or the site has told the visitor what was wrong (a field error became
 * visible). Mirrors `screenplay/bom-registration/products-form.ts#WaitForTheProductFormToBeAnswered`.
 */
export const WaitForTheStandardBomFormToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the standard BOM form to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        const submitButton = await actor.answer(
          StandardBomsPage.submitButton(),
        );
        if (!(await submitButton.isVisible())) {
          return;
        }
        const errorCount = await actor.answer(
          StandardBomsPage.formErrors().count(),
        );
        if (errorCount > 0) {
          const firstError = await actor.answer(
            StandardBomsPage.formErrors().first(),
          );
          if (await firstError.isVisible()) {
            return;
          }
        }
        if (await theOpenDialogShowsAnAlert(actor)) {
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw theDialogWasNotAnswered('standard BOM dialog');
    },
  );

/** Same idea as `WaitForTheStandardBomFormToBeAnswered`, for the delete confirmation dialog. */
export const WaitForTheDeleteConfirmationToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the delete confirmation to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        const confirmButton = await actor.answer(
          StandardBomsPage.confirmDeleteButton(),
        );
        if (!(await confirmButton.isVisible())) {
          return;
        }
        if (await theOpenDialogShowsAnAlert(actor)) {
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw theDialogWasNotAnswered('standard BOM dialog');
    },
  );

/**
 * Picks an option off an already-open `mat-select` by its visible text — the mechanism
 * `productSelect()`/`activeToggle()` are both driven through. ASSUMPTION: Angular Material renders
 * each option with an implicit ARIA `option` role, the same way a native `<select>`'s `<option>`s
 * do.
 */
export const SelectOption = (
  comboBox: Answerable<PageElement>,
  optionText: string,
): Task =>
  Task.where(
    d`#actor selects "${optionText}"`,
    Click.on(comboBox),
    Click.on(
      PageElement.located(By.role('option', { name: optionText, exact: true })),
    ),
  );

const EnsureStandardBomFormErrorShown = (description: string): Task =>
  Task.where(
    description,
    WaitUntil(StandardBomsPage.formErrors().count(), isGreaterThan(0)),
  );

/** "پیغام خطای کد MI نشان داده شود" / "پیغام خطای کد MI تکراری نشان داده شود" */
export const EnsureMiCodeErrorShown = (): Task =>
  EnsureStandardBomFormErrorShown('#actor ensures the MI-code error was shown');

export const EnsureDuplicateMiCodeErrorShown = (): Task =>
  EnsureStandardBomFormErrorShown(
    '#actor ensures the duplicate-MI-code error was shown',
  );

/** "پیغام خطای متراژ استاندارد نشان داده شود" */
export const EnsureStandardLengthErrorShown = (): Task =>
  EnsureStandardBomFormErrorShown(
    '#actor ensures the standard-length error was shown',
  );

/** "پیغام خطای عدم تعیین وضعیت فعال بودن نشان داده شود" */
export const EnsureActiveNotSpecifiedErrorShown = (): Task =>
  EnsureStandardBomFormErrorShown(
    '#actor ensures the active-not-specified error was shown',
  );

/**
 * Chooses the MI a new standard BOM is registered under — a searchable combobox offering each MI as
 * «<MI code> — <product full name>» (ASSUMPTION, plan `2026-12-07-manufacturing-information.md`):
 * the MI code is typed to narrow the list and the matching option clicked.
 */
export const SearchAndSelectMi = (miCode: string): Task =>
  ChooseFromSearchableSelect(
    StandardBomsPage.miSelect(),
    miCode,
    PageElement.located(
      By.role('option', {
        name: new RegExp(`^${escapedForARegExp(miCode)}( — .+)?$`),
      }),
    ),
  );

/**
 * Fills in a fresh standard weight for every material of the MI with `miCode`, in the open
 * standard BOM form — which reaches a weight field only by its material's name
 * (`StandardBomsPage.weightField`), so the MI's composition is read first.
 */
export const FillInTheStandardWeightsOfTheMi = (miCode: string): Interaction =>
  Interaction.where(
    d`#actor fills in a standard weight for each material of MI "${miCode}"`,
    async (actor) => {
      const mi = await readTheMiWithCode(actor, miCode);
      for (const component of mi.components) {
        for (const material of component.materials) {
          await Enter.theValue(`${freshWeightInGrams()}`)
            .into(StandardBomsPage.weightField(material.name))
            .performAs(actor);
        }
      }
    },
  );
