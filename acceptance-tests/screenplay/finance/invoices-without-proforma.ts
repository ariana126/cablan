import {
  Activity,
  Actor,
  actorCalled,
  Answerable,
  d,
  Interaction,
  Question,
  QuestionAdapter,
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
  not,
} from '@serenity-js/assertions';
import {
  GetRequest,
  LastResponse,
  PostRequest,
  PutRequest,
  Send,
} from '@serenity-js/rest';
import {
  Click,
  Enter,
  isVisible,
  Navigate,
  PageElement,
  Text,
  Value,
} from '@serenity-js/web';
import {
  ChooseFromMultipleSelect,
  ChooseFromSelect,
} from '../common/choose-from-select';
import { theFinancePageOpenedIs } from '../common/finance-page-context';
import {
  isoDateToJalaliDate,
  jalaliDateToIsoDate,
} from '../common/jalali-datetime';
import {
  performAsAnObserverOtherThanTheActor,
  readAsTheSystemAdmin,
} from '../common/observer';
import {
  LogInAsPersona,
  LogInAsPersonaUnlessLoggedIn,
  realNameFor,
} from '../common/personas';
import { PickJalaliDateTime } from '../common/pick-jalali-date-time';
import { WaitUntil } from '../common/polling';
import {
  EnsureProblemDetail,
  ProblemDetailBody,
} from '../common/problem-detail';
import { keepingTheSpotlight } from '../common/spotlight';
import { theLastVersionedWriteWasOn } from '../common/stale-write-context';
import { taskDependingOn } from '../common/task-depending-on';
import { OpenFromTheMainMenu } from '../home/main-menu-access';
import { InvoiceDialog, InvoicePage, InvoicesPage } from '../ui/invoices-page';
import { ProformaSettlement } from '../ui/proforma-page';
import {
  forgetTheInvoiceReferences,
  invoicePath,
  isListedWithoutAProforma,
  referenceOfTheInvoice,
} from './invoice-references';
import { detailPath, referenceOfTheProforma } from './proforma-status';
import { actAsTheActor, read, RowsAtOnce } from './receipts-and-credit';
import { theProformasOfTheInvoiceInNosa } from './sales-documents';
import {
  AMOUNT_KIND_OPTIONS,
  amountFrom,
  AmountKind,
  EnsureTheDialogClosed,
  METHOD_LABELS,
  methodsFrom,
  onTheColumns,
  PaymentMethod,
  ReplaceTheValue,
  WaitForTheDialogToBeAnswered,
} from './settlement-terms';

/**
 * Domain layer for invoices-without-proforma.feature (finance area 3b, issue #185; design
 * `docs/superpowers/specs/2026-12-22-finance-invoices-without-proforma-design.md`, contract pinned in
 * the plan of the same date).
 *
 * Doors: preconditions over HTTP as the persona named (204 required); «تلاش …» over HTTP as the
 * actor, logged in afresh, a 4xx required («پیغام خطای …» judges which); an invoice's status and what
 * an attempt left alone over HTTP, read by an observer; entering, changing and removing terms, and
 * what the list and the invoice's page show, through the browser.
 */

type Row = Record<string, string>;

type DueBasis = 'date' | 'after-invoice';

/** One term as `PUT …/settlement-terms` takes it (dates ISO). */
interface InvoiceTermBody {
  amountKind: AmountKind;
  amount: number | null;
  methods: PaymentMethod[];
  dueBasis: DueBasis;
  dueDate: string | null;
  dueDays: number | null;
}

type HistoryAction = 'register-terms' | 'change-terms' | 'remove-terms';

interface InvoiceListItemView {
  reference: string;
  number: string | null;
  amount: number | null;
  status: 'without-terms' | 'with-terms';
}

interface InvoiceDetailView extends InvoiceListItemView {
  version: number;
  terms: InvoiceTermBody[] | null;
  obligations: unknown[];
  /** Newest first. */
  history: { action: HistoryAction }[];
}

/** Terms as a step names them: rows, or the dialog's shortcut «کل مبلغ در تاریخ فاکتور». */
export interface TermsEntry {
  terms: InvoiceTermBody[];
  byTheShortcut: boolean;
}

const WHOLE_AMOUNT = 'کل مبلغ در تاریخ فاکتور';
const REGISTER_TERMS = 'ثبت شرایط تسویه';
const EDIT_TERMS = 'ویرایش شرایط تسویه';
const REMOVE_TERMS = 'حذف شرایط تسویه';
const ALL = 'همه';
const OUT = 'خارج از محاسبه';
const OBLIGATIONS = 'تعهدات';
const HISTORY = 'سابقه';
const STATE = 'وضعیت';
const CHANGE = 'تغییر';
const USER = 'کاربر';

/** The part of the warning no other text of the dialog says. */
const OPEN_PROFORMA_WARNING = 'پیش‌فاکتوری دارد که هنوز کامل فاکتور نشده است';

const DUE_BASIS_OPTIONS: Record<DueBasis, string> = {
  date: 'تاریخ مشخص',
  'after-invoice': 'پس از فاکتور',
};

const ACTION_LABELS: Record<HistoryAction, string> = {
  'register-terms': 'ثبت شرایط تسویه',
  'change-terms': 'تغییر شرایط تسویه',
  'remove-terms': 'حذف شرایط تسویه',
};

const STATUSES: Record<string, InvoiceListItemView['status']> = {
  'بدون شرایط تسویه': 'without-terms',
  'دارای شرایط تسویه': 'with-terms',
};

// ---------------------------------------------------------------------------------------------
// Values: the Gherkin's wording

/** «تاریخ D» / «N روز پس از فاکتور». */
const dueFrom = (
  text: string,
): Pick<InvoiceTermBody, 'dueBasis' | 'dueDate' | 'dueDays'> => {
  const written = read(text);
  const date = /^تاریخ (\d{4}\/\d{2}\/\d{2})$/.exec(written);
  if (date) {
    return {
      dueBasis: 'date',
      dueDate: jalaliDateToIsoDate(date[1]),
      dueDays: null,
    };
  }
  const afterInvoice = /^(\d+) روز پس از فاکتور$/.exec(written);
  if (afterInvoice) {
    return {
      dueBasis: 'after-invoice',
      dueDate: null,
      dueDays: Number(afterInvoice[1]),
    };
  }
  throw new Error(
    `"${text}" is no due date of an invoice's term (expected «تاریخ D» or «N روز پس از فاکتور»).`,
  );
};

/** One term from its amount, its methods and when it is due. */
export const oneTerm = (
  amount: string,
  methods: string,
  due: string,
): TermsEntry => ({
  terms: [
    { ...amountFrom(amount), methods: methodsFrom(methods), ...dueFrom(due) },
  ],
  byTheShortcut: false,
});

/** The Gherkin's «مبلغ | روش پرداخت | سررسید» table. */
export const termsFromGherkin = (rows: readonly Row[]): TermsEntry => ({
  terms: rows.flatMap(
    (row) => oneTerm(row['مبلغ'], row['روش پرداخت'], row['سررسید']).terms,
  ),
  byTheShortcut: false,
});

/** «کل مبلغ در تاریخ فاکتور»: one remainder, in cash, due on the invoice's date. */
export const termsNamed = (name: string): TermsEntry => {
  if (read(name) !== read(WHOLE_AMOUNT)) {
    throw new Error(
      `"${name}" names no settlement terms (expected «${WHOLE_AMOUNT}»).`,
    );
  }
  return {
    terms: oneTerm('الباقی', 'نقد/واریز', '0 روز پس از فاکتور').terms,
    byTheShortcut: true,
  };
};

// ---------------------------------------------------------------------------------------------
// What this scenario noted

/** Each invoice's obligations just before an attempt, by reference. */
const obligationsBefore = new Map<string, unknown[]>();

export const forgetTheInvoices = (): void => {
  forgetTheInvoiceReferences();
  obligationsBefore.clear();
};

const readTheInvoice = async (number: string): Promise<InvoiceDetailView> =>
  readAsTheSystemAdmin<InvoiceDetailView>(
    invoicePath(await referenceOfTheInvoice(number)),
  );

// ---------------------------------------------------------------------------------------------
// The API door

type Write = (invoice: InvoiceDetailView) => Activity;

const reasonPart = (reason?: string): { reason?: string } =>
  reason === undefined ? {} : { reason };

const saveTheTerms =
  ({ terms }: TermsEntry, reason?: string): Write =>
  ({ reference, version, amount }) =>
    Send.a(
      PutRequest.to(`${invoicePath(reference)}/settlement-terms`).with({
        expectedVersion: version,
        expectedAmount: amount ?? 0,
        ...reasonPart(reason),
        terms,
      }),
    );

const removeTheTerms =
  (reason?: string): Write =>
  ({ reference, version }) =>
    Send.a(
      PostRequest.to(`${invoicePath(reference)}/settlement-terms-removal`).with(
        { expectedVersion: version, ...reasonPart(reason) },
      ),
    );

const writeAsAPrecondition = async (
  personaName: string,
  number: string,
  write: Write,
): Promise<void> => {
  const reference = await referenceOfTheInvoice(number);
  await keepingTheSpotlight(() =>
    actorCalled(personaName).attemptsTo(
      LogInAsPersona(personaName),
      Send.a(GetRequest.to(invoicePath(reference))),
      Ensure.that(LastResponse.status(), equals(200)),
      taskDependingOn(
        `#actor writes the settlement terms of invoice ${number}`,
        LastResponse.body<InvoiceDetailView>(),
        (invoice) => [
          write(invoice),
          Ensure.that(LastResponse.status(), equals(204)),
        ],
      ),
    ),
  );
};

/** With a reason, the terms in force are changed. */
export const saveTheTermsAsAPrecondition = (
  personaName: string,
  number: string,
  entry: TermsEntry,
  reason?: string,
): Promise<void> =>
  writeAsAPrecondition(personaName, number, saveTheTerms(entry, reason));

export const removeTheTermsAsAPrecondition = (
  personaName: string,
  number: string,
  reason: string,
): Promise<void> =>
  writeAsAPrecondition(personaName, number, removeTheTerms(reason));

const EnsureTheRequestWasRefused = (): Activity =>
  Ensure.that(LastResponse.status(), and(isGreaterThan(399), isLessThan(500)));

/**
 * The invoice's version and amount are read behind the scenes, since a role without access may not
 * read them; its obligations are noted for «… تغییری نکرده باشد».
 */
const attemptTheWrite = async (
  actor: Actor,
  number: string,
  write: Write,
): Promise<void> => {
  const invoice = await readTheInvoice(number);
  obligationsBefore.set(invoice.reference, invoice.obligations);
  theLastVersionedWriteWasOn('invoice');
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    write(invoice),
    EnsureTheRequestWasRefused(),
  );
  actorCalled(actor.name);
};

export const attemptToSaveTheTerms = (
  actor: Actor,
  number: string,
  entry: TermsEntry,
  reason?: string,
): Promise<void> => attemptTheWrite(actor, number, saveTheTerms(entry, reason));

export const attemptToRemoveTheTerms = (
  actor: Actor,
  number: string,
  reason?: string,
): Promise<void> => attemptTheWrite(actor, number, removeTheTerms(reason));

export const attemptToViewTheInvoiceList = async (
  actor: Actor,
): Promise<void> => {
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    Send.a(GetRequest.to('finance/invoices')),
    EnsureTheRequestWasRefused(),
  );
  actorCalled(actor.name);
};

/** «لیست فاکتورهای بدون پیش‌فاکتور نمایش داده نشود»: refused, and no list came back. */
export const EnsureTheInvoiceListWasWithheld = (): Task =>
  Task.where(
    '#actor ensures the invoice list was withheld',
    EnsureTheRequestWasRefused(),
    Ensure.that(
      LastResponse.body<{ items?: unknown } | undefined>().as((body) =>
        body?.items === undefined ? 'no list' : 'a list',
      ),
      equals('no list'),
    ),
  );

const REFUSAL_SENTENCES: Record<string, string> = {
  'این فاکتور شرایط تسویه جداگانه دارد؛ ابتدا آن را در «فاکتورهای بدون پیش‌فاکتور» اصلاح یا حذف کنید.':
    'invoice-has-own-terms',
  'این فاکتور روی یک پیش‌فاکتور تبدیل شده است؛ ابتدا آن تبدیل را برگردانید.':
    'invoice-still-converted',
};

export const INVOICE_REFUSAL_SENTENCES = Object.keys(REFUSAL_SENTENCES);

/** «پیغام خطای "…" نشان داده شود»: that conflict, in those words. */
export const EnsureTheRefusalSays = (sentence: string): Task =>
  Task.where(
    d`#actor ensures the refusal says «${sentence}»`,
    EnsureProblemDetail(409, REFUSAL_SENTENCES[sentence]),
    Ensure.that(
      LastResponse.body<ProblemDetailBody>().as((body) =>
        read(body.detail ?? ''),
      ),
      equals(read(sentence)),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Facts, over HTTP, read by an observer other than the actor

const readTheInvoiceFact = async <T>(
  number: string,
  description: string,
  answer: (invoice: InvoiceDetailView) => T,
  expected: T,
): Promise<void> => {
  const reference = await referenceOfTheInvoice(number);
  await performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(invoicePath(reference))),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      Question.about(`${description} of invoice ${number}`, async (actor) =>
        answer(await actor.answer(LastResponse.body<InvoiceDetailView>())),
      ),
      equals<T>(expected),
    ),
  );
};

export const ensureTheInvoiceStatusIs = (
  number: string,
  label: string,
): Promise<void> => {
  const status = STATUSES[label];
  if (status === undefined) {
    throw new Error(`"${label}" is no status of an invoice.`);
  }
  return readTheInvoiceFact(
    number,
    'the status',
    (invoice) => invoice.status,
    status,
  );
};

/** «تعهدات فاکتور … تغییری نکرده باشد»: those the attempt noted before it was made. */
export const ensureTheInvoiceObligationsHaveNotChanged = async (
  number: string,
): Promise<void> => {
  const before = obligationsBefore.get(await referenceOfTheInvoice(number));
  if (before === undefined) {
    throw new Error(
      `No «تلاش …» of this scenario noted the obligations of invoice ${number} first.`,
    );
  }
  await readTheInvoiceFact<unknown[]>(
    number,
    'the obligations',
    (invoice) => invoice.obligations,
    before,
  );
};

// ---------------------------------------------------------------------------------------------
// The browser door: the list

const isShown = async (
  actor: { answer: Actor['answer'] },
  element: Answerable<PageElement>,
): Promise<boolean> => (await actor.answer(element)).isPresent();

const TheInvoiceListHasLoaded = () =>
  Question.about('whether the invoice list has loaded', async (actor) => {
    if (await isShown(actor, InvoicesPage.loadingIndicator())) {
      return false;
    }
    return (
      (await actor.answer(InvoicesPage.rows().count())) > 0 ||
      (await isShown(actor, InvoicesPage.noInvoicesMessage())) ||
      (await isShown(actor, InvoicesPage.alert()))
    );
  });

const WaitForTheInvoiceList = (): Task =>
  Task.where(
    '#actor waits for the list of invoices without a pro-forma',
    WaitUntil(InvoicesPage.heading(), isVisible()),
    WaitUntil(TheInvoiceListHasLoaded(), isTrue()),
  );

const FilterTheInvoiceListBy = (choice: string): Task =>
  Task.where(
    d`#actor filters the invoices by status «${choice}»`,
    ChooseFromSelect(InvoicesPage.statusFilter(), choice),
    WaitUntil(
      Text.of(InvoicesPage.statusFilter()).as(read),
      includes(read(choice)),
    ),
    WaitUntil(TheInvoiceListHasLoaded(), isTrue()),
  );

const OpenTheInvoiceList = (choice?: string): Task =>
  Task.where(
    '#actor opens the list of invoices without a pro-forma',
    OpenFromTheMainMenu.thePage('فاکتورهای بدون پیش‌فاکتور'),
    WaitForTheInvoiceList(),
    ...(choice === undefined ? [] : [FilterTheInvoiceListBy(choice)]),
  );

export const viewTheInvoiceList = (
  actor: Actor,
  statusChoice?: string,
): Promise<void> =>
  actAsTheActor(
    actor,
    '#actor views the invoices without a pro-forma',
    OpenTheInvoiceList(statusChoice),
  );

/** «آن پیغام به لیست فاکتورهای بدون پیش‌فاکتور برود», once its link is followed. */
export const EnsureTheInvoiceListIsOpen = (): Task =>
  Task.where(
    '#actor ensures the list of invoices without a pro-forma is open',
    WaitForTheInvoiceList(),
    WaitUntil(InvoicesPage.rows().count(), isGreaterThan(0)),
  );

/** «فاکتورها به صورت زیر باشد»: exactly these rows, in order, on the columns named. */
export const EnsureTheInvoicesShownAre = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the list shows ${expected.length} invoices`,
    WaitUntil(
      RowsAtOnce(
        InvoicesPage.everyColumnHeader(),
        InvoicesPage.everyCell(),
        columns,
      ),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

export const EnsureTheInvoiceListSays = (sentence: string): Task =>
  Task.where(
    d`#actor ensures the invoice list says «${sentence}»`,
    WaitUntil(
      Text.of(InvoicesPage.content()).as(read),
      includes(read(sentence)),
    ),
  );

const EnsureTheRowShows = (
  reference: string,
  column: string,
  value: string,
): Activity =>
  WaitUntil(
    RowsAtOnce(
      InvoicesPage.everyColumnHeader(),
      InvoicesPage.everyCellOfTheRow(reference),
      [column],
    ),
    equals([{ [column]: read(value) }]),
  );

/** «هشدار فاکتور … "…" باشد»: its row on the list the actor has open. */
export const ensureTheWarningListedIs = async (
  actor: Actor,
  number: string,
  warning: string,
): Promise<void> => {
  const reference = await referenceOfTheInvoice(number);
  await actor.attemptsTo(EnsureTheRowShows(reference, 'هشدار', warning));
};

/** «باقی‌مانده فاکتور … در لیست فاکتورهای بدون پیش‌فاکتور "…" باشد». */
export const ensureTheStillOwedListedIs = async (
  actor: Actor,
  number: string,
  amount: string,
): Promise<void> => {
  const reference = await referenceOfTheInvoice(number);
  await actAsTheActor(
    actor,
    d`#actor looks up what invoice ${number} still owes`,
    OpenTheInvoiceList(ALL),
    EnsureTheRowShows(reference, 'باقی‌مانده', amount),
  );
};

/**
 * «فاکتور … در لیست فاکتورهای بدون پیش‌فاکتور با فیلتر وضعیت "همه" نباشد». Before the filter takes
 * effect the page could look the same, so the API must leave the invoice out too, and the page must
 * show exactly the invoices the API lists.
 */
export const ensureTheInvoiceIsNotListed = async (
  actor: Actor,
  number: string,
  statusChoice: string,
): Promise<void> => {
  const reference = await referenceOfTheInvoice(number);
  if (statusChoice !== ALL) {
    throw new Error(
      `An invoice can be told missing under «${ALL}» only, not «${statusChoice}».`,
    );
  }
  const { items } = await readAsTheSystemAdmin<{
    items: InvoiceListItemView[];
  }>('finance/invoices');
  await actAsTheActor(
    actor,
    d`#actor ensures invoice ${number} is not listed`,
    Ensure.that(
      items.map((invoice) => invoice.reference),
      not(equals<string[]>([])),
    ),
    Ensure.that(
      items.filter((invoice) => invoice.reference === reference).length,
      equals(0),
    ),
    OpenTheInvoiceList(statusChoice),
    WaitUntil(
      RowsAtOnce(InvoicesPage.everyColumnHeader(), InvoicesPage.everyCell(), [
        'شماره',
      ]),
      equals(items.map((invoice) => ({ شماره: invoice.number ?? '-' }))),
    ),
    Ensure.that(InvoicesPage.invoiceLinks(reference).count(), equals(0)),
  );
};

// ---------------------------------------------------------------------------------------------
// The browser door: an invoice's page

const TheTableShown = (
  table: string,
  columns: readonly string[],
): QuestionAdapter<Row[]> =>
  RowsAtOnce(
    InvoicePage.everyHeader(table),
    InvoicePage.everyCell(table),
    columns,
  );

const TheInvoicePageHasLoaded = () =>
  Question.about(
    'whether the invoice page has loaded',
    async (actor) =>
      !(await isShown(actor, InvoicePage.loadingIndicator())) &&
      (await isShown(actor, InvoicePage.factTerms())),
  );

const WaitForTheInvoicePageOf = (numberOrReference: string): Task =>
  Task.where(
    d`#actor waits for the page of invoice ${numberOrReference}`,
    WaitUntil(InvoicePage.heading(numberOrReference), isVisible()),
    WaitUntil(TheInvoicePageHasLoaded(), isTrue()),
    Interaction.where('#actor notes the invoice page is open', () =>
      theFinancePageOpenedIs('invoice'),
    ),
  );

/** The invoice's page, reached from the list on «همه» by its row's link. */
const OpenTheInvoice = ({ reference, number }: InvoiceDetailView): Task =>
  Task.where(
    d`#actor opens invoice ${number ?? reference}`,
    OpenTheInvoiceList(ALL),
    WaitUntil(InvoicesPage.invoiceLink(reference), isPresent()),
    Click.on(InvoicesPage.invoiceLink(reference)),
    WaitForTheInvoicePageOf(number ?? reference),
  );

/**
 * The page of an invoice issued wholly from pro-formas (area 7). The list leaves it out, so its
 * address is opened, once the list has logged the actor in.
 *
 * ASSUMPTION: the page serves such an invoice, and its reference is the one its pro-forma gives.
 */
const OpenTheLinkedInvoice = (number: string, reference: string): Task =>
  Task.where(
    d`#actor opens invoice ${number}`,
    OpenTheInvoiceList(ALL),
    Navigate.to(`/finance/invoices/${encodeURIComponent(reference)}`),
    WaitForTheInvoicePageOf(number),
  );

const theReferenceOfTheLinkedInvoice = async (
  number: string,
): Promise<string> => {
  const [proforma] = theProformasOfTheInvoiceInNosa(number);
  if (proforma === undefined) {
    throw new Error(
      `Invoice ${number} is neither listed nor issued from a pro-forma.`,
    );
  }
  const { invoices } = await readAsTheSystemAdmin<{
    invoices: { reference: string; number: string | null }[];
  }>(detailPath(await referenceOfTheProforma(proforma)));
  const found = invoices.find((invoice) => invoice.number === number);
  if (!found) {
    throw new Error(`Pro-forma ${proforma} has no invoice ${number}.`);
  }
  return found.reference;
};

export const viewTheInvoice = async (
  actor: Actor,
  number: string,
): Promise<void> =>
  actAsTheActor(
    actor,
    d`#actor views invoice ${number}`,
    (await isListedWithoutAProforma(number))
      ? OpenTheInvoice(await readTheInvoice(number))
      : OpenTheLinkedInvoice(
          number,
          await theReferenceOfTheLinkedInvoice(number),
        ),
  );

const OpenTheDialog = (name: string): Activity[] => [
  WaitUntil(InvoicePage.button(name), isPresent()),
  Click.on(InvoicePage.button(name)),
  WaitUntil(InvoiceDialog.named(name), isVisible()),
];

/**
 * «ثبت»: the dialog must close, and the page's history open with this very change on top of the ones
 * it had. The same terms saved twice look alike everywhere else on the page.
 */
const SubmitTheDialog = (
  name: string,
  { history }: InvoiceDetailView,
  action: HistoryAction,
  reason?: string,
): Activity[] => {
  const dialog = () => InvoiceDialog.named(name);
  return [
    ...(reason === undefined
      ? []
      : [
          Enter.theValue(reason).into(
            ProformaSettlement.reasonFieldOf(dialog()),
          ),
        ]),
    Click.on(ProformaSettlement.submitButtonOf(dialog())),
    WaitForTheDialogToBeAnswered(dialog, `«${name}» dialog`),
    EnsureTheDialogClosed(dialog, `«${name}» dialog`),
    WaitUntil(
      TheTableShown(HISTORY, [CHANGE]),
      equals(
        [action, ...history.map((entry) => entry.action)].map((made) => ({
          [CHANGE]: read(ACTION_LABELS[made]),
        })),
      ),
    ),
  ];
};

/**
 * Row N of the terms dialog. Picking a chosen method drops it, so only the methods that differ from
 * the saved row's are picked.
 */
const FillTheTermRow = (
  dialog: () => Answerable<PageElement>,
  position: number,
  term: InvoiceTermBody,
  saved?: InvoiceTermBody,
): Activity[] => {
  const savedMethods = saved?.methods ?? [];
  const toPick = [
    ...term.methods.filter((method) => !savedMethods.includes(method)),
    ...savedMethods.filter((method) => !term.methods.includes(method)),
  ];
  return [
    WaitUntil(InvoiceDialog.termRow(dialog(), position), isPresent()),
    ChooseFromSelect(
      InvoiceDialog.amountKindSelect(dialog(), position),
      AMOUNT_KIND_OPTIONS[term.amountKind],
    ),
    ...(term.amountKind === 'remainder'
      ? []
      : ReplaceTheValue(
          InvoiceDialog.amountField(
            dialog(),
            position,
            term.amountKind === 'fixed' ? 'مبلغ (ریال)' : 'درصد',
          ),
          String(term.amount),
        )),
    ...toPick.map((method) =>
      ChooseFromMultipleSelect(
        InvoiceDialog.methodsSelect(dialog(), position),
        METHOD_LABELS[method],
      ),
    ),
    ChooseFromSelect(
      InvoiceDialog.dueBasisSelect(dialog(), position),
      DUE_BASIS_OPTIONS[term.dueBasis],
    ),
    ...(term.dueDate === null
      ? ReplaceTheValue(
          InvoiceDialog.dueDaysField(dialog(), position),
          String(term.dueDays),
        )
      : [
          PickJalaliDateTime.dateOf(isoDateToJalaliDate(term.dueDate)).in(
            InvoiceDialog.dueDateField(dialog(), position),
          ),
        ]),
  ];
};

/** The dialog opens with the saved rows, or with one empty one. */
const FillTheRows = (
  dialog: () => Answerable<PageElement>,
  terms: readonly InvoiceTermBody[],
  saved: readonly InvoiceTermBody[],
): Activity[] => {
  const opensWith = Math.max(1, saved.length);
  return [
    ...terms.flatMap((term, index) => [
      ...(index < opensWith
        ? []
        : [Click.on(InvoiceDialog.addRowButton(dialog()))]),
      ...FillTheTermRow(dialog, index + 1, term, saved[index]),
    ]),
    ...Array.from({ length: Math.max(0, opensWith - terms.length) }, (_, i) =>
      Click.on(InvoiceDialog.removeRowButton(dialog(), opensWith - i)),
    ),
  ];
};

/** The shortcut must leave exactly one row: the remainder, in cash, 0 days after the invoice. */
const TakeTheShortcut = (dialog: () => Answerable<PageElement>): Activity[] => {
  const selected = (select: Answerable<PageElement>, option: string) =>
    WaitUntil(Text.of(select).as(read), includes(read(option)));
  return [
    Click.on(InvoiceDialog.wholeAmountButton(dialog())),
    WaitUntil(InvoiceDialog.termRows(dialog()).count(), equals(1)),
    selected(
      InvoiceDialog.amountKindSelect(dialog(), 1),
      AMOUNT_KIND_OPTIONS.remainder,
    ),
    selected(InvoiceDialog.methodsSelect(dialog(), 1), METHOD_LABELS.cash),
    selected(
      InvoiceDialog.dueBasisSelect(dialog(), 1),
      DUE_BASIS_OPTIONS['after-invoice'],
    ),
    Ensure.that(
      Value.of(InvoiceDialog.dueDaysField(dialog(), 1)).as(read),
      equals('0'),
    ),
  ];
};

const termsDialogOf = (invoice: InvoiceDetailView): string =>
  invoice.terms === null ? REGISTER_TERMS : EDIT_TERMS;

const OpenTheTermsDialog = (invoice: InvoiceDetailView): Activity[] => [
  OpenTheInvoice(invoice),
  ...OpenTheDialog(termsDialogOf(invoice)),
  WaitUntil(
    InvoiceDialog.termRow(InvoiceDialog.named(termsDialogOf(invoice)), 1),
    isPresent(),
  ),
];

const FillAndSubmitTheTerms = (
  invoice: InvoiceDetailView,
  { terms, byTheShortcut }: TermsEntry,
  reason?: string,
): Activity[] => {
  const name = termsDialogOf(invoice);
  const dialog = () => InvoiceDialog.named(name);
  return [
    ...(byTheShortcut
      ? TakeTheShortcut(dialog)
      : FillTheRows(dialog, terms, invoice.terms ?? [])),
    ...SubmitTheDialog(
      name,
      invoice,
      invoice.terms === null ? 'register-terms' : 'change-terms',
      reason,
    ),
  ];
};

/** «{actor} شرایط تسویه فاکتور … را … ثبت می کند / با دلیل … تغییر می دهد». */
export const saveTheTermsOnThePage = async (
  actor: Actor,
  number: string,
  entry: TermsEntry,
  reason?: string,
): Promise<void> => {
  const invoice = await readTheInvoice(number);
  await actAsTheActor(
    actor,
    d`#actor saves the settlement terms of invoice ${number}`,
    ...OpenTheTermsDialog(invoice),
    ...FillAndSubmitTheTerms(invoice, entry, reason),
  );
};

export const removeTheTermsOnThePage = async (
  actor: Actor,
  number: string,
  reason: string,
): Promise<void> => {
  const invoice = await readTheInvoice(number);
  await actAsTheActor(
    actor,
    d`#actor removes the settlement terms of invoice ${number}`,
    OpenTheInvoice(invoice),
    ...OpenTheDialog(REMOVE_TERMS),
    ...SubmitTheDialog(REMOVE_TERMS, invoice, 'remove-terms', reason),
  );
};

/** «{actor} ثبت شرایط تسویه فاکتور … را آغاز می کند»: the dialog is left open. */
export const beginToRegisterTheTerms = async (
  actor: Actor,
  number: string,
): Promise<void> => {
  const invoice = await readTheInvoice(number);
  await actAsTheActor(
    actor,
    d`#actor begins to register the settlement terms of invoice ${number}`,
    ...OpenTheTermsDialog(invoice),
  );
};

/** «{actor} بتواند شرایط تسویه فاکتور … را با … ثبت کند», in the dialog left open. */
export const registerTheTermsInTheOpenDialog = async (
  actor: Actor,
  number: string,
  entry: TermsEntry,
): Promise<void> => {
  const invoice = await readTheInvoice(number);
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    ...FillAndSubmitTheTerms(invoice, entry),
  );
  actorCalled(actor.name);
};

const TheOpenDialogText = () =>
  Text.of(InvoiceDialog.named(REGISTER_TERMS)).as(read);

export const EnsureTheDialogWarns = (warning: string): Task =>
  Task.where(
    '#actor ensures the dialog warns of a pro-forma not fully invoiced',
    WaitUntil(TheOpenDialogText(), includes(read(warning))),
  );

/** Said of the dialog left open, which has shown its first row. */
export const EnsureTheDialogWarnsOfNoProforma = (): Task =>
  Task.where(
    '#actor ensures the dialog warns of no pro-forma',
    Ensure.that(TheOpenDialogText(), includes(read(WHOLE_AMOUNT))),
    Ensure.that(
      TheOpenDialogText(),
      not(includes(read(OPEN_PROFORMA_WARNING))),
    ),
  );

// ---------------------------------------------------------------------------------------------
// What the invoice's page shows, after a change the actor just made on it

/** The page still open is that invoice's: a `Then` must not read another one's tables. */
const EnsureThePageIsOf = async (number: string): Promise<Activity> => {
  const invoice = await readTheInvoice(number);
  return Task.where(
    d`#actor ensures the page of invoice ${number} is open`,
    WaitUntil(
      InvoicePage.heading(invoice.number ?? invoice.reference),
      isVisible(),
    ),
    WaitUntil(TheInvoicePageHasLoaded(), isTrue()),
  );
};

/** «تعهدات (فعال) فاکتور … به صورت زیر باشد»: exactly these rows, in order. */
export const ensureTheObligationsShownAre = async (
  actor: Actor,
  number: string,
  expected: readonly Row[],
  { activeOnly }: { activeOnly: boolean },
): Promise<void> => {
  const columns = Object.keys(expected[0] ?? {});
  await actor.attemptsTo(
    await EnsureThePageIsOf(number),
    WaitUntil(
      Question.about('the obligations shown', async (reader) =>
        onTheColumns(
          (
            await reader.answer(TheTableShown(OBLIGATIONS, [...columns, STATE]))
          ).filter((row) => !activeOnly || row[STATE] === 'فعال'),
          columns,
        ),
      ),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/** «تعهدات فاکتور … "خارج از محاسبه" باشند»: every one of them, and there is at least one. */
export const ensureEveryObligationShownIs = async (
  actor: Actor,
  number: string,
  state: string,
): Promise<void> => {
  if (state !== OUT) {
    throw new Error(`Expected «${OUT}», not "${state}".`);
  }
  const { obligations } = await readTheInvoice(number);
  await actor.attemptsTo(
    await EnsureThePageIsOf(number),
    Ensure.that(obligations.length, isGreaterThan(0)),
    WaitUntil(
      TheTableShown(OBLIGATIONS, [STATE]),
      equals(obligations.map(() => ({ [STATE]: read(OUT) }))),
    ),
  );
};

/** «هشدارهای فاکتور … "-" باشد»: the page is read and has no warning. */
export const ensureTheInvoiceHasNoWarning = async (
  actor: Actor,
  number: string,
): Promise<void> => {
  await actor.attemptsTo(
    await EnsureThePageIsOf(number),
    Ensure.that(InvoicePage.warningsRegions().count(), equals(0)),
  );
};

/** «سابقه آن از جدیدترین به قدیمی ترین به صورت زیر باشد», said of an invoice's page. */
export const EnsureTheInvoiceHistoryIs = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the invoice's history has ${expected.length} entries`,
    WaitUntil(
      TheTableShown(HISTORY, columns),
      equals(
        onTheColumns(
          expected.map((row) =>
            USER in row ? { ...row, [USER]: realNameFor(row[USER]) } : row,
          ),
          columns,
        ),
      ),
    ),
  );
};
