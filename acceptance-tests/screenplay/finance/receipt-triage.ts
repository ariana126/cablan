import {
  Actor,
  actorCalled,
  d,
  Interaction,
  Question,
  Task,
} from '@serenity-js/core';
import {
  and,
  Ensure,
  equals,
  includes,
  isGreaterThan,
  isLessThan,
  isPresent,
  isTrue,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { Click, Enter, isVisible, Text, Value } from '@serenity-js/web';
import { ChooseFromSelect } from '../common/choose-from-select';
import { theFinancePageOpenedIs } from '../common/finance-page-context';
import { hasVanished, isGone } from '../common/is-gone';
import { performAsAnObserverOtherThanTheActor } from '../common/observer';
import { LogInAsPersona, realNameFor } from '../common/personas';
import { PickJalaliDateTime } from '../common/pick-jalali-date-time';
import { WaitUntil } from '../common/polling';
import { keepingTheSpotlight } from '../common/spotlight';
import { theLastVersionedWriteWasOn } from '../common/stale-write-context';
import { OpenFromTheMainMenu } from '../home/main-menu-access';
import { ReceiptTriagePage } from '../ui/receipt-triage-page';
import { attemptToView, Row } from './page-reading';
import {
  ReceiptDecision,
  SendTheDecision,
  theReceiptInTriage,
  theRowOf,
  TRIAGE,
  TriageList,
  TriageRow,
} from './receipt-decisions';
import {
  actAsTheActor,
  read,
  ReceiptName,
  receiptNamed,
  RowsAtOnce,
  SubmitTheDialog,
} from './receipts-and-credit';
import { onTheColumns } from './settlement-terms';

/**
 * Domain layer for receipt-triage.feature: the treasurer allocates each receipt to sales or sets it
 * aside (design `docs/superpowers/specs/2026-12-28-finance-receipt-triage-design.md`).
 *
 * Doors: the plain actions and what the page shows through the browser; preconditions and «تلاش …»
 * over HTTP as the persona named; where a receipt's triage stands over HTTP, read by an observer
 * other than the actor. The plain actions see their own decision on the page before they end.
 */

const STATE_LABELS: Record<TriageRow['state'], string> = {
  pending: 'منتظر تصمیم',
  'to-sales': 'تخصیص‌یافته به فروش',
  'set-aside': 'کنارگذاشته',
};

const EVERY_STATE = 'همه';

/** Each decision's button, and the dialog that asks for its reason. */
const DECISIONS: Record<ReceiptDecision, { button: string; dialog: string }> = {
  'to-sales': { button: 'تخصیص به فروش', dialog: 'تخصیص دریافت به فروش' },
  'set-aside': { button: 'کنار گذاشتن', dialog: 'کنار گذاشتن دریافت' },
};

// ---------------------------------------------------------------------------------------------
// The page

const TheRowsShown = (columns: readonly string[]) =>
  RowsAtOnce(
    ReceiptTriagePage.everyHeader(),
    ReceiptTriagePage.everyCell(),
    columns,
  );

/** Nothing is loading, and receipts, the «none» message or a refusal are on screen. */
const TheListHasLoaded = () =>
  Question.about(
    'whether the receipt triage has loaded',
    async (actor) =>
      (await hasVanished(actor, ReceiptTriagePage.loadingIndicator())) &&
      ((await actor.answer(TheRowsShown(['سند']))).length > 0 ||
        !(await hasVanished(actor, ReceiptTriagePage.noReceiptsMessage())) ||
        !(await hasVanished(actor, ReceiptTriagePage.alert()))),
  );

const OpenTheTriage = (): Task =>
  Task.where(
    '#actor opens the receipt triage from the main menu',
    OpenFromTheMainMenu.thePage('دریافت پرداخت'),
    WaitUntil(ReceiptTriagePage.heading(), isVisible()),
    WaitUntil(TheListHasLoaded(), isTrue()),
    Ensure.that(ReceiptTriagePage.alert(), isGone()),
  );

const ShowEveryState = (): Task =>
  Task.where(
    '#actor shows the receipts in every state',
    ChooseFromSelect(ReceiptTriagePage.stateSelect(), EVERY_STATE),
    WaitUntil(
      Text.of(ReceiptTriagePage.stateSelect()).as(read),
      includes(EVERY_STATE),
    ),
    WaitUntil(TheListHasLoaded(), isTrue()),
  );

/** «{actor} صفحه دریافت پرداخت را مشاهده می کند» — as it opens, on the pending receipts. */
export const viewTheTriage = (actor: Actor): Promise<void> =>
  actAsTheActor(actor, '#actor views the receipt triage', OpenTheTriage());

/** «{actor} دریافت‌های روز "…" را با همه وضعیت‌ها در صفحه دریافت پرداخت مشاهده می کند». */
export const viewEveryReceiptOfTheDay = (
  actor: Actor,
  day: string,
): Promise<void> =>
  actAsTheActor(
    actor,
    d`#actor views every receipt of ${day}`,
    OpenTheTriage(),
    ShowEveryState(),
    PickJalaliDateTime.dateOf(day).in(ReceiptTriagePage.dayField()),
    WaitUntil(
      Value.of(ReceiptTriagePage.dayField().dateInput()).as(read),
      equals(read(day)),
    ),
  );

/** «ردیف‌های دریافت پرداخت به صورت زیر باشد» — exactly these, in order. */
export const EnsureTheTriageRowsAre = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the triage shows ${expected.length} receipts`,
    WaitUntil(TheRowsShown(columns), equals(onTheColumns(expected, columns))),
  );
};

/** «جمع دریافت‌های منتظر تصمیم "N ردیف، X ریال" باشد». */
export const EnsureThePendingTotalIs = (total: string): Task =>
  Task.where(
    d`#actor ensures the pending receipts add up to ${total}`,
    WaitUntil(
      Text.of(ReceiptTriagePage.pendingTotal()).as(read),
      equals(read(total)),
    ),
  );

/** What «وضعیت» shows of a receipt, one value per row of it. */
const TheStateShownOf = ({ kind, id, label }: ReceiptName) =>
  Question.about(d`the state shown of ${label}`, async (actor) =>
    (await actor.answer(TheRowsShown(['سند', 'شماره چک', 'وضعیت'])))
      .filter((row) =>
        kind === 'cheque'
          ? row['شماره چک'] === id
          : row['سند'] === id && row['شماره چک'] === '-',
      )
      .map((row) => row['وضعیت']),
  );

/**
 * A decision taken from the receipt's row, every state shown so that the row stays; with a reason,
 * through the dialog that asks for one. The row must then show the new state, a set-aside receipt's
 * reason after it.
 */
const decideOnThePage = (
  actor: Actor,
  receiptText: string,
  decision: ReceiptDecision,
  reason?: string,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  const { button, dialog } = DECISIONS[decision];
  const rowButton = ReceiptTriagePage.rowButton(button, receipt.label);
  return actAsTheActor(
    actor,
    d`#actor decides «${button}» on ${receipt.label}`,
    OpenTheTriage(),
    ShowEveryState(),
    WaitUntil(rowButton, isPresent()),
    Click.on(rowButton),
    ...(reason === undefined
      ? []
      : [
          WaitUntil(ReceiptTriagePage.dialog(dialog), isVisible()),
          Enter.theValue(reason).into(
            ReceiptTriagePage.reasonField(ReceiptTriagePage.dialog(dialog)),
          ),
          ...SubmitTheDialog(dialog),
        ]),
    WaitUntil(
      TheStateShownOf(receipt),
      equals([
        read(
          decision === 'set-aside'
            ? `${STATE_LABELS[decision]} ${reason}`
            : STATE_LABELS[decision],
        ),
      ]),
    ),
  );
};

/** «{actor} … را (با دلیل "…") به فروش تخصیص می دهد»; a receipt set aside needs the reason. */
export const allocateToSalesOnThePage = (
  actor: Actor,
  receiptText: string,
  reason?: string,
): Promise<void> => decideOnThePage(actor, receiptText, 'to-sales', reason);

/** «{actor} … را با دلیل "…" کنار می گذارد». */
export const setAsideOnTheTriagePage = (
  actor: Actor,
  receiptText: string,
  reason: string,
): Promise<void> => decideOnThePage(actor, receiptText, 'set-aside', reason);

/** «{actor} سابقه … را در دریافت پرداخت مشاهده می کند» — the dialog, left open for «سابقه آن …». */
export const viewTheReceiptHistory = (
  actor: Actor,
  receiptText: string,
): Promise<void> => {
  const { label } = receiptNamed(receiptText);
  const history = ReceiptTriagePage.rowButton('سابقه', label);
  return actAsTheActor(
    actor,
    d`#actor views the history of ${label}`,
    OpenTheTriage(),
    ShowEveryState(),
    WaitUntil(history, isPresent()),
    Click.on(history),
    WaitUntil(ReceiptTriagePage.historyDialog(), isVisible()),
    Interaction.where('#actor notes the receipt history is open', () =>
      theFinancePageOpenedIs('receipt-triage'),
    ),
  );
};

/** «سابقه آن از جدیدترین به قدیمی ترین به صورت زیر باشد», said of the history dialog. */
export const EnsureTheReceiptHistoryIs = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the receipt's history has ${expected.length} decisions`,
    WaitUntil(
      RowsAtOnce(
        ReceiptTriagePage.everyHistoryHeader(),
        ReceiptTriagePage.everyHistoryCell(),
        columns,
      ),
      equals(
        onTheColumns(
          expected.map((row) => ({
            ...row,
            کاربر: realNameFor(row['کاربر']),
          })),
          columns,
        ),
      ),
    ),
  );
};

// ---------------------------------------------------------------------------------------------
// Preconditions — over the API, as the persona

const decideAsAPrecondition = async (
  personaName: string,
  receiptText: string,
  decision: ReceiptDecision,
  reason?: string,
): Promise<void> => {
  const row = await theReceiptInTriage(receiptNamed(receiptText));
  await keepingTheSpotlight(() =>
    actorCalled(personaName).attemptsTo(
      LogInAsPersona(personaName),
      SendTheDecision(decision, row, reason),
      Ensure.that(LastResponse.status(), equals(204)),
    ),
  );
};

/** «{persona} … را به فروش تخصیص داده باشد». */
export const allocateToSalesAsAPrecondition = (
  personaName: string,
  receiptText: string,
): Promise<void> => decideAsAPrecondition(personaName, receiptText, 'to-sales');

/** «{persona} دریافت کنارگذاشته سند "…" را با دلیل "…" به فروش تخصیص داده باشد». */
export const allocateTheSetAsideToSalesAsAPrecondition = async (
  personaName: string,
  receiptText: string,
  reason: string,
): Promise<void> => {
  await ensureTheTriageStateIs(receiptText, STATE_LABELS['set-aside']);
  await decideAsAPrecondition(personaName, receiptText, 'to-sales', reason);
};

/** «{persona} … را با دلیل "…" کنار گذاشته باشد». */
export const setAsideAsAPrecondition = (
  personaName: string,
  receiptText: string,
  reason: string,
): Promise<void> =>
  decideAsAPrecondition(personaName, receiptText, 'set-aside', reason);

// ---------------------------------------------------------------------------------------------
// «تلاش …» — over the API as the actor, a 4xx required

const attemptTheDecision = async (
  actor: Actor,
  receiptText: string,
  decision: ReceiptDecision,
  reason?: string,
): Promise<void> => {
  theLastVersionedWriteWasOn('customer-account');
  const row = await theReceiptInTriage(receiptNamed(receiptText));
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    SendTheDecision(decision, row, reason),
    Ensure.that(
      LastResponse.status(),
      and(isGreaterThan(399), isLessThan(500)),
    ),
  );
  actorCalled(actor.name);
};

export const attemptToAllocateToSales = (
  actor: Actor,
  receiptText: string,
): Promise<void> => attemptTheDecision(actor, receiptText, 'to-sales');

/** «… را (با دلیل "…" / بدون دلیل) کنار بگذارد» — «بدون دلیل» sends none. */
export const attemptToSetAside = (
  actor: Actor,
  receiptText: string,
  reason?: string,
): Promise<void> => attemptTheDecision(actor, receiptText, 'set-aside', reason);

export const attemptToViewTheTriage = (actor: Actor): Promise<void> =>
  attemptToView(actor, TRIAGE);

// ---------------------------------------------------------------------------------------------
// Facts — over the API

/** «وضعیت … در دریافت پرداخت (همچنان) "…" (با دلیل "…") باشد». */
export const ensureTheTriageStateIs = (
  receiptText: string,
  state: string,
  reason?: string,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  return performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(`${TRIAGE}?state=all`)),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      Question.about(d`where ${receipt.label} stands`, async (actor) => {
        const row = theRowOf(
          receipt,
          await actor.answer(LastResponse.body<TriageList>()),
        );
        return [
          read(STATE_LABELS[row.state]),
          ...(reason === undefined ? [] : [read(row.reason ?? '-')]),
        ];
      }),
      equals([state, ...(reason === undefined ? [] : [reason])].map(read)),
    ),
  );
};

/** «… هنوز تعیین تکلیف نشده باشد» — checked, not arranged. */
export const ensureTheReceiptIsUndecided = (
  receiptText: string,
): Promise<void> => ensureTheTriageStateIs(receiptText, STATE_LABELS.pending);
