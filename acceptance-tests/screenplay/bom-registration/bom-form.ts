import {
  Answerable,
  AnswersQuestions,
  d,
  Interaction,
  notes,
  Question,
  Task,
  UsesAbilities,
} from '@serenity-js/core';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { isGreaterThan, isPresent, isTrue } from '@serenity-js/assertions';
import {
  By,
  Click,
  isEnabled,
  isVisible,
  Navigate,
  PageElement,
} from '@serenity-js/web';
import { BomsPage } from '../ui/boms-page';
import { HomePage } from '../ui/home-page';
import { AuthNotes, LogIn } from '../common/login';
import { PersonaCredentialsNotes } from '../common/personas';
import { ChooseRowAction } from '../common/row-actions';
import {
  theDialogWasNotAnswered,
  theOpenDialogShowsAnAlert,
} from '../common/dialog-answer';
import { hasVanished } from '../common/is-gone';

/**
 * Establishes a real browser session before the daily BOMs page is ever navigated to — mirrors
 * `screenplay/bom-registration/standard-bom-form.ts#EstablishBrowserSession`; see that module's
 * comment for the full reasoning.
 */
const EstablishBrowserSession = (): Task =>
  Task.where(
    '#actor establishes a browser session for the daily BOMs UI',
    LogIn.using(
      notes<AuthNotes>().get('username'),
      notes<PersonaCredentialsNotes>().get('password'),
    ),
  );

/** The "locate task" every UI-driving daily BOM task below starts from. ASSUMPTION: route "/boms". */
export const LocateBomsPage = (): Task =>
  Task.where(
    '#actor locates the daily BOMs page',
    EstablishBrowserSession(),
    Navigate.to('/boms'),
    WaitUntil(BomsPage.heading(), isVisible()),
  );

export const OpenNewBomForm = (): Task =>
  Task.where(
    '#actor opens the new daily BOM form',
    LocateBomsPage(),
    Click.on(BomsPage.addButton()),
    WaitUntil(BomsPage.orderNumberField(), isVisible()),
  );

/**
 * The same form, opened from the home page's «ثبت آنالیز روزانه جدید» shortcut (group «کنترل
 * مصرف مواد», issue #79): logging in lands on home, and the shortcut leads to `/boms` with the form
 * already open — no «ثبت آنالیز روزانه» click in between.
 */
export const OpenNewBomFormFromTheHomePage = (): Task =>
  Task.where(
    '#actor opens the new daily BOM form from the home page',
    EstablishBrowserSession(),
    WaitUntil(
      HomePage.shortcutNamed('کنترل مصرف مواد', 'ثبت آنالیز روزانه جدید'),
      isVisible(),
    ),
    Click.on(
      HomePage.shortcutNamed('کنترل مصرف مواد', 'ثبت آنالیز روزانه جدید'),
    ),
    WaitUntil(BomsPage.orderNumberField(), isVisible()),
  );

export const OpenEditBomForm = (orderNumber: string): Task =>
  Task.where(
    `#actor opens the edit form for the daily BOM "${orderNumber}"`,
    LocateBomsPage(),
    ChooseRowAction(orderNumber, 'edit'),
    WaitUntil(BomsPage.orderNumberField(), isVisible()),
  );

/**
 * «ویرایش» on the daily BOM preview — which closes the preview and opens the ordinary edit form
 * for the BOM just registered, so every edit rule applies unchanged. Starts from the open preview
 * (`bom-preview.ts#EnsurePreviewShown`), not from a navigation: the preview exists only straight
 * after a registration, and reloading the page would lose it.
 */
export const ChooseToEditFromThePreview = (): Task =>
  Task.where(
    '#actor chooses to edit the daily BOM from its preview',
    Click.on(BomsPage.previewEditButton()),
    WaitUntil(BomsPage.orderNumberField(), isVisible()),
  );

export const OpenDeleteConfirmation = (orderNumber: string): Task =>
  Task.where(
    `#actor opens the delete confirmation for the daily BOM "${orderNumber}"`,
    LocateBomsPage(),
    ChooseRowAction(orderNumber, 'delete'),
    WaitUntil(BomsPage.confirmDeleteButton(), isVisible()),
  );

/**
 * Whether the daily BOM form is currently showing an error — either a field-level `<mat-error>`
 * (`BomsPage.formErrors()`) or the form's own root-level one (`BomsPage.formError()`). Both are
 * real, distinct surfaces this form uses (see `BomsPage.formError()`'s own comment for why one
 * rejection needs the second), so anything that waits for "an error was shown" has to check both.
 *
 * Field errors are checked by PRESENCE (`count() > 0`), not `.isVisible()`: `mat-dialog-content`
 * scrolls (`overflow-y: auto; max-height: 32rem` — `bom-form-dialog.scss`), and a composition with
 * enough materials can genuinely push one out of the dialog's visible scrollport. Confirmed
 * empirically against the real page: a material's `<mat-error>` element that's scrolled out still
 * has real, non-zero layout (`getBoundingClientRect`, `display: block`, `visibility: visible`) —
 * it's `count() > 0`-present — but `@serenity-js/web`'s `isVisible()` additionally checks
 * `document.elementFromPoint()` at the element's centre to catch occlusion, and an element clipped
 * by an `overflow: auto` ancestor's scrollport fails that check even though it's genuinely
 * rendered. The root error (`<p class="form-error" role="alert">`) sits outside that scrollable
 * area — see `BomsPage.formError()`'s own comment — so it's never scrolled out, and checking its
 * `.isVisible()` is both correct and necessary (it's how a rejection with no field to attach to is
 * told apart from no rejection at all).
 */
const aFormErrorIsVisible = async (
  actor: AnswersQuestions & UsesAbilities,
): Promise<boolean> => {
  const fieldErrorCount = await actor.answer(BomsPage.formErrors().count());
  if (fieldErrorCount > 0) {
    return true;
  }
  const rootError = await actor.answer(BomsPage.formError());
  return rootError.isVisible();
};

/**
 * `aFormErrorIsVisible` above, wrapped as a `Question` so it can be `Wait.until`-ed on directly —
 * used by `EnsureInvalidMaterialWeightErrorShown`, whose error can land on EITHER surface
 * depending on which invalid-weight rule triggered it: an emptied weight has "no reliable field
 * path" (see `BomsPage.formError()`'s own comment) and falls through to the root error, while a
 * weight explicitly set to zero is caught by the client-side `min()` validator and renders as a
 * per-material `<mat-error>` instead. The narrower `EnsureBomFormErrorShown`/`formErrors()`-only
 * check below only covers the second case, so it can't be reused here.
 */
const AFormErrorIsVisible = () =>
  Question.about('whether a form error is visible', aFormErrorIsVisible);

/**
 * Submitting a form means clicking *and* waiting for the answer (this suite's waiting convention):
 * polls until either the dialog has closed — the order number field is gone from the page, meaning
 * the request succeeded — or the site has told the visitor what was wrong (a field-level or
 * root-level error became visible). Mirrors
 * `screenplay/bom-registration/standard-bom-form.ts#WaitForTheStandardBomFormToBeAnswered`.
 *
 * "Closed" is judged by the field's **absence**, never by `isVisible()`: the order number field
 * sits at the top of a scrolling `mat-dialog-content`, and typing the last of several weights
 * scrolls it out of the scrollport, where `isVisible()`'s hit-test reads it as invisible. The
 * poll then returned on its first pass, the request still in flight, and the next step's
 * `GET boms` could run before the daily BOM was stored (CI run 50772313818, shards 1 and 3:
 * registring-bom's three-line and two-line «آنالیز روزانه زیر …» registrations, answered in
 * 8–18 ms, the screenshot showing the dialog open and scrolled to its weights).
 */
export const WaitForTheBomFormToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the daily BOM form to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        if (await hasVanished(actor, BomsPage.orderNumberField())) {
          return;
        }
        if (await aFormErrorIsVisible(actor)) {
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw theDialogWasNotAnswered('daily BOM dialog');
    },
  );

/** Same idea as `WaitForTheBomFormToBeAnswered`, for the delete confirmation dialog. */
export const WaitForTheDeleteConfirmationToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the delete confirmation to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        const confirmButton = await actor.answer(
          BomsPage.confirmDeleteButton(),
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
      throw theDialogWasNotAnswered('daily BOM dialog');
    },
  );

/**
 * Picks an option off an already-open `mat-select` by text it CONTAINS — the mechanism
 * `BomsPage.miCodeSelect()` is driven through. A module-owned copy of
 * `standard-bom-form.ts#SelectOption`, not a shared import: each feature area owns its own small
 * form-driving helpers independently, the same way the backend's `boms` module owns its own
 * `Weight` value object rather than reusing `standard-boms`' one.
 *
 * Deliberately **not** `By.role('option', { name: optionText })`: the real markup
 * (`bom-form-dialog.ts`) may render an option's accessible name as the MI code followed by a
 * detail (`"«miCode» — …"`; it was the brand until issue #142), and this helper is only ever handed the MI code — a prefix of that
 * name, never the whole thing. That looks like a job for `{ exact: false }`, but it isn't one:
 * `@serenity-js/playwright`'s `By.role` compiles to Playwright's raw `role=` selector-engine
 * string, whose `[name=…]` attribute is *always* a whole-string match — `exact` only toggles its
 * `i`/`s` (case) suffix, never turns it into a substring search the way the higher-level
 * `page.getByRole()` API does. (Confirmed empirically against the real page: `role=option[name="…
 * "i]` with a prefix never matches, `page.getByRole('option', {name: '…'})` does.) `mat-option` is
 * Angular Material's own host element selector, so `:has-text()` — a genuine substring match, case
 * -insensitive — reaches the same option by its rendered text instead.
 */
export const SelectOption = (
  comboBox: Answerable<PageElement>,
  optionText: string,
): Task =>
  Task.where(
    d`#actor selects "${optionText}"`,
    Click.on(comboBox),
    Click.on(
      PageElement.located(By.cssContainingText('mat-option', optionText)),
    ),
  );

const EnsureBomFormErrorShown = (description: string): Task =>
  Task.where(
    description,
    WaitUntil(BomsPage.formErrors().count(), isGreaterThan(0)),
  );

/** "پیغام خطای شماره سفارش نشان داده شود" */
export const EnsureOrderNumberErrorShown = (): Task =>
  EnsureBomFormErrorShown('#actor ensures the order-number error was shown');

/** "پیغام خطای شماره ردیابی نشان داده شود" */
export const EnsureTrackingNumberErrorShown = (): Task =>
  EnsureBomFormErrorShown('#actor ensures the tracking-number error was shown');

/**
 * "پیغام خطای وزن مواد اولیه نامعتبر نشان داده شود" / "... داده شود" — one shared error message
 * covers both "left empty" and "set to zero", per the dispatch this automation was written
 * against, so both rules' negative examples reuse this single task.
 */
export const EnsureInvalidMaterialWeightErrorShown = (): Task =>
  Task.where(
    '#actor ensures the invalid-material-weight error was shown',
    WaitUntil(AFormErrorIsVisible(), isTrue()),
  );

/**
 * Chooses `miCode` in the form's «کد MI» select (issue #101) — which offers only the codes of the
 * order typed into «شماره سفارش», so the order number goes in first. Choosing it clones that
 * standard BOM's composition into the form; this waits until a weight field has appeared.
 *
 * The order's codes arrive with a lookup after the number is typed, and a `mat-select` with no
 * options refuses to open — a click straight after typing opened nothing and the option never came
 * (CI run 42043228165). The select is disabled (`aria-disabled`, which Playwright's enabled check
 * honours) until the codes are loaded, so this waits for it to be enabled, opens it, and waits for
 * the option to be there before clicking it. Used by the registration and the edit form alike.
 */
export const ChooseMiCode = (miCode: string): Task =>
  Task.where(
    d`#actor chooses MI code "${miCode}"`,
    WaitUntil(BomsPage.miCodeSelect(), isEnabled()),
    Click.on(BomsPage.miCodeSelect()),
    WaitUntil(BomsPage.miCodeOption(miCode), isPresent()),
    Click.on(BomsPage.miCodeOption(miCode)),
    WaitUntil(BomsPage.weightFields().count(), isGreaterThan(0)),
  );
