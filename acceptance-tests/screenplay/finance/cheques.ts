import {
  Activity,
  Actor,
  actorInTheSpotlight,
  d,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { Enter } from '@serenity-js/web';
import { performAsAnObserverOtherThanTheActor } from '../common/observer';
import { WaitUntil } from '../common/polling';
import { CustomerAccountPage } from '../ui/customer-account-page';
import {
  AccountWrites,
  actAsTheActor,
  attemptTheWrite,
  ensureOfTheProformaFlags,
  HISTORY,
  nameOf,
  OpenTheAccountList,
  OpenTheCustomerAccount,
  OpenTheDialog,
  read,
  receiptNamed,
  ReceiptName,
  SubmitTheDialog,
  theAccountHolding,
  TheAccountsShownAtOnce,
  TheAccountTableRows,
  TheReceiptRowsWhere,
  TheReceiptShown,
  theReceiptNow,
  writeAsAPrecondition,
} from './receipts-and-credit';
import {
  ChangeTheChequeMovesInNosa,
  ChequeMoveInNosa,
  theDetailCodeInNosaOf,
} from './sales-documents';

/**
 * Domain layer for cheques.feature (finance area 5, issue #183; design
 * `docs/superpowers/specs/2026-12-22-finance-cheques-design.md`, HTTP and markup contract pinned in
 * `docs/superpowers/plans/2026-12-22-finance-cheques.md`). A cheque is a receipt of area 4's customer
 * account, so finding it, writing on its account and reading the page are `receipts-and-credit.ts`'s.
 *
 * Doors: a cheque's moves through the test stack's `POST testing/finance/receipts`; decisions already
 * made and «تلاش …» over HTTP; the two decisions, and what the account list and page show of a
 * cheque, through the browser; a pro-forma's flags over HTTP.
 *
 * ASSUMPTION — the frontend is built in parallel to this file: the column «وضعیت چک», the buttons
 * «برگشت <label> به پرداخت‌نشده» and «در انتظار وصول <label>» with dialogs of the same names, and the
 * two flags' and the history's wording are the pinned contract, not yet confirmed by a suite run.
 */

const BOUNCED = 'چک برگشتی';
const AWAITING = 'چک برگشتی در انتظار وصول';
const BOUNCED_CHEQUE_FLAGS = [BOUNCED, AWAITING].map(read);

const WARNING = 'هشدار';
const NOT_A_COLUMN = '(ستون نیست)';

// ---------------------------------------------------------------------------------------------
// A cheque's moves in Nosa

const MOVES: Record<string, ChequeMoveInNosa['to']> = {
  واگذاری: 'passed-on',
  'ارسال به بانک': 'collection',
  وصول: 'bank',
  برگشت: 'bounced',
  'عودت به مشتری': 'handed-back',
};

/** «واگذاری 1405/09/28، برگشت 1405/10/02» — each move and its Jalali day, in order; «-» is none. */
const movesFromGherkin = (text: string): ChequeMoveInNosa[] =>
  text.trim() === '-'
    ? []
    : text.split('،').map((item) => {
        const [, name, date] =
          /^(.+) (\d{4}\/\d{2}\/\d{2})$/.exec(read(item)) ?? [];
        const to = MOVES[name];
        if (!to) {
          throw new Error(
            `"${item.trim()}" is no move of a cheque (expected one of ` +
              `${Object.keys(MOVES).join('، ')}, then its date).`,
          );
        }
        return { to, date };
      });

/** «گردش چک "…" در نوسا "…" باشد» — these moves and no others. */
export const SetTheChequeMovesInNosa = (number: string, moves: string): Task =>
  ChangeTheChequeMovesInNosa(number, () => movesFromGherkin(moves));

/** «پس از آن گردش چک "…" در نوسا "…" باشد» — these moves after the ones it already had. */
export const AddChequeMovesInNosa = (number: string, moves: string): Task =>
  ChangeTheChequeMovesInNosa(number, (before) => [
    ...before,
    ...movesFromGherkin(moves),
  ]);

// ---------------------------------------------------------------------------------------------
// Decisions already made, and refused ones — over the API

const decidedAsAPrecondition =
  (write: 'cheque-returns' | 'cheque-waits') =>
  (personaName: string, receiptText: string, reason: string): Promise<void> => {
    const receipt = receiptNamed(receiptText);
    return writeAsAPrecondition(
      personaName,
      theAccountHolding(receipt),
      write,
      AccountWrites.aboutTheReceipt(receipt, reason),
    );
  };

/** «{persona} … را با دلیل … به پرداخت‌نشده برگردانده باشد». */
export const returnToUnpaidAsAPrecondition =
  decidedAsAPrecondition('cheque-returns');

/** «{persona} … را با دلیل … در انتظار وصول گذاشته باشد». */
export const awaitCollectionAsAPrecondition =
  decidedAsAPrecondition('cheque-waits');

/** «{actor} تلاش می کند … را (با دلیل … / بدون دلیل) به پرداخت‌نشده برگرداند» — a 4xx required. */
export const attemptToReturnToUnpaid = (
  actor: Actor,
  receiptText: string,
  reason?: string,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  return attemptTheWrite(
    actor,
    theAccountHolding(receipt),
    'cheque-returns',
    AccountWrites.aboutTheReceipt(receipt, reason),
  );
};

// ---------------------------------------------------------------------------------------------
// The two decisions — through the account page

/**
 * The cheque's button on its account's page, the reason in the dialog of the same name, «ثبت»: the
 * dialog must close, and the page then show what the decision changed.
 */
const decideOnThePage = async (
  actor: Actor,
  receiptText: string,
  reason: string,
  dialogName: (receipt: ReceiptName) => string,
  outcome: (receipt: ReceiptName) => Activity[],
): Promise<void> => {
  const { receipt, account } = await theReceiptNow(receiptText);
  const name = dialogName(receipt);
  await actAsTheActor(
    actor,
    d`#actor decides on ${receipt.label} on the account page`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...OpenTheDialog(name),
    Enter.theValue(reason).into(
      CustomerAccountPage.reasonField(CustomerAccountPage.dialog(name)),
    ),
    ...SubmitTheDialog(name),
    ...outcome(receipt),
  );
};

/** «{actor} … را با دلیل … به پرداخت‌نشده برمی گرداند» — nothing stays allocated or in credit. */
export const returnToUnpaidOnThePage = (
  actor: Actor,
  receiptText: string,
  reason: string,
): Promise<void> =>
  decideOnThePage(
    actor,
    receiptText,
    reason,
    (receipt) => `برگشت ${receipt.label} به پرداخت‌نشده`,
    (receipt) => [
      WaitUntil(TheReceiptShown(receipt, 'تخصیص‌یافته'), equals(['0'])),
      WaitUntil(TheReceiptShown(receipt, 'به اعتبار'), equals(['0'])),
    ],
  );

/** «{actor} … را با دلیل … در انتظار وصول می گذارد» — its flag says so. */
export const awaitCollectionOnThePage = (
  actor: Actor,
  receiptText: string,
  reason: string,
): Promise<void> =>
  decideOnThePage(
    actor,
    receiptText,
    reason,
    (receipt) => `در انتظار وصول ${receipt.label}`,
    (receipt) => [
      WaitUntil(TheReceiptShown(receipt, WARNING), equals([read(AWAITING)])),
    ],
  );

// ---------------------------------------------------------------------------------------------
// What the account page already open shows

/** «وضعیت چک "…" "…" باشد» — the state's label, with the bounce's date where there is one. */
export const EnsureTheChequeStateShownIs = (
  receiptText: string,
  state: string,
): Task => {
  const receipt = receiptNamed(receiptText);
  return Task.where(
    d`#actor ensures the state of ${receipt.label} is ${state}`,
    Ensure.that(TheReceiptShown(receipt, 'وضعیت چک'), equals([read(state)])),
  );
};

/** «چک "…" با مبلغ "…" و بدون هشدار در دریافت‌های آن باشد» — one row of that cheque, unflagged. */
export const EnsureTheChequeIsShownUnflagged = (
  number: string,
  amount: string,
): Task =>
  Task.where(
    d`#actor ensures cheque ${number} is shown without a warning`,
    Ensure.that(
      TheReceiptRowsWhere(
        d`the rows of cheque ${number}`,
        ['شماره چک', 'مبلغ', WARNING],
        (row) => row['شماره چک'] === read(number),
        ['مبلغ', WARNING],
      ),
      equals([{ مبلغ: read(amount), [WARNING]: '-' }]),
    ),
  );

const bouncedChequeFlagsIn = (cell: string): string[] =>
  cell
    .split('،')
    .map((label) => label.trim())
    .filter((label) => BOUNCED_CHEQUE_FLAGS.includes(label));

/**
 * The bounced-cheque flags in the one «هشدار» cell read. Throws unless there is exactly one, with
 * something in it («-» for no flag): a missing row or column must not read as «no flag».
 */
const TheBouncedChequeFlagsIn = (
  description: string,
  cells: QuestionAdapter<string[]>,
): QuestionAdapter<string[]> =>
  Question.about(description, async (actor) => {
    const shown = await actor.answer(cells);
    if (shown.length !== 1 || ['', NOT_A_COLUMN].includes(shown[0])) {
      throw new Error(
        `Expected one «${WARNING}» cell for ${description}, but read: ${JSON.stringify(shown)}.`,
      );
    }
    return bouncedChequeFlagsIn(shown[0]);
  });

/** «چک "…" هشدار چک برگشتی نداشته باشد» — neither of the two flags on its row. */
export const EnsureTheReceiptHasNoBouncedChequeFlag = (
  receiptText: string,
): Task => {
  const receipt = receiptNamed(receiptText);
  return Task.where(
    d`#actor ensures ${receipt.label} is not flagged as bounced`,
    Ensure.that(
      TheBouncedChequeFlagsIn(
        `the bounced-cheque flags of ${receipt.label}`,
        TheReceiptShown(receipt, WARNING),
      ),
      equals([]),
    ),
  );
};

// ---------------------------------------------------------------------------------------------
// What the list and the account page show, opened by the check itself: these steps name the
// customer, and are said after other pages were viewed

/**
 * «هشدار حساب مشتری "…" "…" باشد» — on the account list, this bounced-cheque flag and not the other.
 * The account's further flags are not judged: another receipt may be unallocated.
 */
export const ensureTheAccountIsFlagged = (
  customerName: string,
  flag: string,
): Promise<void> => {
  const detailCode = theDetailCodeInNosaOf(customerName);
  return actAsTheActor(
    actorInTheSpotlight(),
    d`#actor ensures the account of ${customerName} is flagged ${flag}`,
    OpenTheAccountList(),
    Ensure.that(
      TheBouncedChequeFlagsIn(
        `the bounced-cheque flags of the account of ${customerName}`,
        Question.about('the warnings of the account', async (actor) =>
          (await actor.answer(TheAccountsShownAtOnce(['کد تفصیلی', WARNING])))
            .filter((row) => row['کد تفصیلی'] === read(detailCode))
            .map((row) => row[WARNING]),
        ),
      ),
      equals([read(flag)]),
    ),
  );
};

/** «هشدار چک "…" در حساب مشتری "…" "…" باشد» — exactly this in the row of the cheque. */
export const ensureTheReceiptIsFlaggedOnTheAccount = (
  receiptText: string,
  customerName: string,
  flag: string,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  return actAsTheActor(
    actorInTheSpotlight(),
    d`#actor ensures ${receipt.label} is flagged ${flag}`,
    OpenTheCustomerAccount(customerName, theDetailCodeInNosaOf(customerName)),
    Ensure.that(TheReceiptShown(receipt, WARNING), equals([read(flag)])),
  );
};

/** «سابقه حساب مشتری "…" شامل "…" با دلیل "…" باشد» — one such entry, that reason on it. */
export const ensureTheAccountHistoryHas = (
  customerName: string,
  change: string,
  reason: string,
): Promise<void> =>
  actAsTheActor(
    actorInTheSpotlight(),
    d`#actor ensures the history of ${customerName} has «${change}»`,
    OpenTheCustomerAccount(customerName, theDetailCodeInNosaOf(customerName)),
    Ensure.that(
      Question.about(d`the reason given for «${change}»`, async (actor) =>
        (await actor.answer(TheAccountTableRows(HISTORY, ['تغییر', 'دلیل'])))
          .filter((row) => row['تغییر'] === read(change))
          .map((row) => row['دلیل']),
      ),
      equals([read(reason)]),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Facts — over the API

/**
 * «درباره چک "…" تصمیمی گرفته نشده باشد» — checked, not arranged: it bounced, still settles what it
 * paid, and nobody has marked it as awaiting collection.
 */
export const ensureNothingIsDecidedOfTheCheque = async (
  receiptText: string,
): Promise<void> => {
  const { receipt, view } = await theReceiptNow(receiptText);
  await performAsAnObserverOtherThanTheActor(
    Ensure.that(
      Question.about(`the bounced-cheque flags of ${receipt.label}`, () =>
        view.flags.filter((flag) => flag.startsWith('bounced-cheque')),
      ),
      equals<string[]>(['bounced-cheque']),
    ),
  );
};

/** «پیش‌فاکتور "…" هشدار چک برگشتی نداشته باشد» — neither of the two flags on it. */
export const ensureTheProformaHasNoBouncedChequeFlag = (
  proformaNumber: string,
): Promise<void> =>
  ensureOfTheProformaFlags(
    proformaNumber,
    "the pro-forma's bounced-cheque flags",
    (flags) => flags.filter((flag) => flag.startsWith('bounced-cheque')),
    [],
  );
