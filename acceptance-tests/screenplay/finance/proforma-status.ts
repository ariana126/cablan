import {
  Activity,
  Actor,
  actorCalled,
  d,
  Interaction,
  notes,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import {
  Ensure,
  equals,
  isGreaterThan,
  isTrue,
  or,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { Click, Enter, isVisible, Text } from '@serenity-js/web';
import { systemClock } from '../../support/system-clock';
import { FreezeTimeAt, LetItBeToday } from '../common/clock';
import {
  isoDateToJalaliDate,
  jalaliDateToIsoDate,
  tehranJalaliDateOf,
} from '../common/jalali-datetime';
import {
  behindTheScenesAsTheSystemAdmin,
  performAsAnObserverOtherThanTheActor,
  readAsTheSystemAdmin,
} from '../common/observer';
import {
  LogInAsPersona,
  LogInAsPersonaUnlessLoggedIn,
  realNameFor,
  RenewApiSession,
  renewTheSessionInTheSpotlight,
} from '../common/personas';
import { PickJalaliDateTime } from '../common/pick-jalali-date-time';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { theFinancePageOpenedIs } from '../common/finance-page-context';
import { proformaMovesAreWatchedInTheAuditLog } from '../common/proforma-audit-context';
import { keepingTheSpotlight } from '../common/spotlight';
import { taskDependingOn } from '../common/task-depending-on';
import { theOpenDialogShowsAnAlert } from '../common/dialog-answer';
import {
  auditEventIdsFor,
  pollForANewAuditEventId,
} from '../audit-logging/audit-log-details';
import { AuditAction } from '../audit-logging/view-audit-log';
import { OpenDialog } from '../ui/dialog-alert';
import { ProformaPage } from '../ui/proforma-page';
import { ProformasPage } from '../ui/proformas-page';
import { noteTheObligationsBeforeTheAttempt } from './obligation-baseline';
import { asTheGherkinWritesIt, ViewTheProformaList } from './proforma-list';
import {
  PutTheFinanceStartDate,
  theFinanceStartDate,
  theProformaInNosaNumbered,
} from './sales-documents';

/**
 * Domain layer for proforma-status.feature (finance area 1; design
 * `docs/superpowers/specs/2026-12-20-finance-proforma-status-design.md` §5, HTTP and markup contract
 * pinned in `docs/superpowers/plans/2026-12-20-finance-proforma-status.md`) and for the moves
 * viewing-audit-log.feature's pro-forma rule makes as preconditions.
 *
 * Doors: preconditions and «تلاش …» attempts over HTTP (`POST finance/proformas/:reference/<move>`,
 * every one carrying `expectedStatus`), facts over HTTP read by an observer other than the actor
 * (`GET finance/proformas/:reference`), and the plain moves and views through the pro-forma page,
 * reached the way a person reaches it — the list, filtered to «همه», then the number's link.
 */

export type ProformaStatus = 'awaiting' | 'approved' | 'void' | 'closed';
export type ProformaMove =
  'approve' | 'step-back' | 'void' | 'close' | 'reopen';

const STATUS_BY_LABEL: Record<string, ProformaStatus> = {
  'در انتظار تأیید': 'awaiting',
  تأییدشده: 'approved',
  باطل: 'void',
  مختومه: 'closed',
};

/** A status as the Gherkin writes it («تأییدشده»), to the wire's (`approved`). */
export const proformaStatusFor = (label: string): ProformaStatus => {
  const status = STATUS_BY_LABEL[label.trim()];
  if (!status) {
    throw new Error(
      `"${label}" is not a pro-forma status (expected one of: ` +
        `${Object.keys(STATUS_BY_LABEL).join(', ')}).`,
    );
  }
  return status;
};

const labelOf = (status: ProformaStatus): string =>
  Object.entries(STATUS_BY_LABEL).find(([, value]) => value === status)![0];

/** Each move's route and the label of its button (and of its history entry), in the contract's order. */
const MOVES: Record<
  ProformaMove,
  { route: string; button: string; auditAction: AuditAction }
> = {
  approve: { route: 'approval', button: 'تأیید', auditAction: 'Approved' },
  'step-back': {
    route: 'step-back',
    button: 'برگشت به در انتظار تأیید',
    auditAction: 'ReturnedToPending',
  },
  void: { route: 'voiding', button: 'ابطال', auditAction: 'Voided' },
  close: { route: 'closure', button: 'مختومه کردن', auditAction: 'Closed' },
  reopen: { route: 'reopening', button: 'بازگشایی', auditAction: 'Reopened' },
};

const MOVE_ORDER: readonly ProformaMove[] = [
  'approve',
  'step-back',
  'void',
  'close',
  'reopen',
];

/** «تلاش می کند پیش‌فاکتور … را <verb> کند» — the verb, to the move. */
const MOVE_BY_VERB: Record<string, ProformaMove> = {
  تأیید: 'approve',
  باطل: 'void',
  مختومه: 'close',
  بازگشایی: 'reopen',
};

export const proformaMoveNamed = (verb: string): ProformaMove => {
  const move = MOVE_BY_VERB[verb];
  if (!move) {
    throw new Error(
      `"${verb}" names no pro-forma move (expected one of: ` +
        `${Object.keys(MOVE_BY_VERB).join(', ')}).`,
    );
  }
  return move;
};

/** What a move asks for besides the status the user saw: a reason, or an approval date (Jalali). */
export interface MoveDetails {
  reason?: string;
  approvalDate?: string;
}

/**
 * A move «بدون دلیل» still has to be told apart from one the backend never got to: the attempts that
 * are about something else send a routine reason, so only the check the scenario names can refuse.
 */
const ROUTINE_REASON = 'بررسی شد';

interface ProformaListItem {
  reference: string;
  number: string;
}

interface ProformaMoveView {
  move: ProformaMove;
}

/**
 * What voiding or closing the pro-forma would do now (area 7b, issue #187); both amounts are 0 while
 * `blockedBy` says why it can't be done.
 */
export interface EndingView {
  blockedBy: string | null;
  released: number;
  toCredit: number;
}

/** `null` for a move the pro-forma's status doesn't allow. */
type Endings = Record<'void' | 'close', EndingView | null>;

export interface ProformaDetail {
  reference: string;
  number: string;
  status: ProformaStatus;
  approvalDate: string | null;
  allowedMoves: ProformaMove[];
  history: ProformaMoveView[];
  endings: Endings;
}

/** What a person sees of a pro-forma before moving it, and the move then sends back. */
type SeenProforma = Pick<ProformaDetail, 'status' | 'endings'>;

const whatIsSeenOf = ({ status, endings }: ProformaDetail): SeenProforma => ({
  status,
  endings,
});

export const detailPath = (reference: string): string =>
  `finance/proformas/${encodeURIComponent(reference)}`;

// ---------------------------------------------------------------------------------------------
// The pro-forma a sentence means

/** The pro-forma «آن» refers to: the last one a precondition named. Reset before every scenario. */
let thatProformaNumber: string | undefined;

export const forgetThatProforma = (): void => {
  thatProformaNumber = undefined;
};

/** A precondition of another area of finance (area 2's terms and deliveries) names «آن». */
export const rememberThatProforma = (number: string): void => {
  thatProformaNumber = number;
};

export const thatProforma = (): string => {
  if (!thatProformaNumber) {
    throw new Error(
      '«آن» names no pro-forma: no earlier step of this scenario named one.',
    );
  }
  return thatProformaNumber;
};

/**
 * The source's key for the pro-forma with this number (opaque — never built, only looked up): from
 * `GET finance/proformas`, which lists every status. A pro-forma finance can't see (dated before
 * the start date — «… در پیش‌فاکتورهای فروش نیست») is not listed, so its key is read with the start
 * date moved back to its date for that one look, then put back; both through the test stack's door.
 */
export const referenceOfTheProforma = async (
  number: string,
): Promise<string> => {
  const { items } = await readAsTheSystemAdmin<{ items: ProformaListItem[] }>(
    'finance/proformas',
  );
  const listed = items.find((item) => item.number === number);
  return listed ? listed.reference : referenceOfAProformaOutOfSight(number);
};

const referenceOfAProformaOutOfSight = (number: string): Promise<string> => {
  const held = theProformaInNosaNumbered(number);
  const start = theFinanceStartDate();
  if (!held || !start) {
    throw new Error(
      `Pro-forma ${number} is not in the list, and the scenario put no such series-20 pro-forma ` +
        'in Nosa (or set no start date to put back) to look it up by.',
    );
  }
  return behindTheScenesAsTheSystemAdmin(async (admin) => {
    let items: ProformaListItem[];
    try {
      await admin.attemptsTo(
        PutTheFinanceStartDate(held.date),
        Send.a(GetRequest.to('finance/proformas')),
        Ensure.that(LastResponse.status(), equals(200)),
      );
      items = (
        await admin.answer(LastResponse.body<{ items: ProformaListItem[] }>())
      ).items;
    } finally {
      await admin.attemptsTo(PutTheFinanceStartDate(start));
    }
    const found = items.find((item) => item.number === number);
    if (!found) {
      throw new Error(
        `Pro-forma ${number} is not listed even from its own date.`,
      );
    }
    return found.reference;
  });
};

/** What the pro-forma shows now, read behind the scenes; `undefined` when it can't be read (404). */
const whatIsSeenNowOf = (
  reference: string,
): Promise<SeenProforma | undefined> =>
  behindTheScenesAsTheSystemAdmin(async (admin) => {
    await admin.attemptsTo(Send.a(GetRequest.to(detailPath(reference))));
    if ((await admin.answer(LastResponse.status())) !== 200) {
      return undefined;
    }
    return whatIsSeenOf(
      await admin.answer(LastResponse.body<ProformaDetail>()),
    );
  });

// ---------------------------------------------------------------------------------------------
// The API door

/** The amounts an ending was seen to have, as the writes that end a pro-forma send them. */
export const expectedAmountsOf = (
  ending: EndingView | null,
): { expectedToCredit: number; expectedReleased: number } => ({
  expectedToCredit: ending?.toCredit ?? 0,
  expectedReleased: ending?.released ?? 0,
});

const moveBody = (
  move: ProformaMove,
  seen: SeenProforma,
  details: MoveDetails,
): Record<string, string | number> => ({
  expectedStatus: seen.status,
  ...(move === 'void' || move === 'close'
    ? expectedAmountsOf(seen.endings[move])
    : {}),
  ...(details.reason !== undefined ? { reason: details.reason } : {}),
  ...(details.approvalDate !== undefined
    ? { approvalDate: jalaliDateToIsoDate(details.approvalDate) }
    : {}),
});

const SendTheMove = (
  reference: string,
  move: ProformaMove,
  seen: SeenProforma,
  details: MoveDetails,
): Activity =>
  Send.a(
    PostRequest.to(`${detailPath(reference)}/${MOVES[move].route}`).with(
      moveBody(move, seen, details),
    ),
  );

/** What the actor noted they saw of a pro-forma (the concurrency rule's «… دیده باشند»). */
interface SeenProformaNotes {
  seenProforma: { reference: string } & SeenProforma;
}

/**
 * Logs the persona in. Where the move is watched in the audit log, a persona not yet provisioned
 * gets their account a minute before the move, so the account's own «ثبت کاربر» entry can't share
 * the move's instant and sort beside it as «آخرین رویداد» — the move itself stays on the minute
 * the scenario stated (proforma-status's history reads it).
 */
const logInAs = (personaName: string): Activity[] => {
  if (!proformaMovesAreWatchedInTheAuditLog() || personaName === 'یاشار') {
    return [LogInAsPersona(personaName)];
  }
  const now = systemClock.now();
  return [
    FreezeTimeAt(new Date(now.getTime() - 60_000)),
    LogInAsPersona(personaName),
    FreezeTimeAt(now),
    LogInAsPersona(personaName),
  ];
};

/**
 * An approval dated after the system's today can't be made, so a precondition that states one says
 * the day has come: the clock moves to that day (and the sessions the scenario follows are renewed,
 * as «امروز … باشد» does). viewing-audit-log's Factory Manager example states no time, and its
 * background leaves the clock in 1403.
 */
const letTheDayComeIfItHasNot = async (jalaliDate: string): Promise<void> => {
  if (tehranJalaliDateOf(systemClock.now()) >= jalaliDate) {
    return;
  }
  await keepingTheSpotlight(() =>
    actorCalled('یاشار').attemptsTo(LetItBeToday(jalaliDate)),
  );
  await renewTheSessionInTheSpotlight();
  await keepingTheSpotlight(() =>
    actorCalled('یاشار').attemptsTo(RenewApiSession()),
  );
};

/**
 * «پیش‌فاکتور … با تاریخ تأیید … تأیید شده باشد», «{persona} آن را با دلیل … به در انتظار تأیید
 * برگردانده باشد», … — the move made true over the API by the persona (یاشار where the Gherkin names
 * nobody), sending the status (and, to void or close, the amounts) they read just before, and checked to have been taken (204). Where
 * the scenario watches the audit log, it waits until the move's entry is there.
 */
export const moveTheProformaAsAPrecondition = async (
  personaName: string,
  number: string,
  move: ProformaMove,
  details: MoveDetails = {},
): Promise<void> => {
  thatProformaNumber = number;
  const reference = await referenceOfTheProforma(number);
  if (move === 'approve' && details.approvalDate !== undefined) {
    await letTheDayComeIfItHasNot(details.approvalDate);
  }
  const watched = proformaMovesAreWatchedInTheAuditLog();
  let entriesBefore: string[] = [];
  if (watched) {
    await keepingTheSpotlight(async () => {
      const admin = actorCalled('یاشار');
      await admin.attemptsTo(LogInAsPersona('یاشار'));
      entriesBefore = await auditEventIdsFor(admin, reference);
    });
  }
  await keepingTheSpotlight(() =>
    actorCalled(personaName).attemptsTo(
      ...logInAs(personaName),
      Send.a(GetRequest.to(detailPath(reference))),
      Ensure.that(LastResponse.status(), equals(200)),
      taskDependingOn(
        `#actor makes the "${move}" move on pro-forma ${number}`,
        LastResponse.body<ProformaDetail>(),
        (detail) => [
          SendTheMove(reference, move, whatIsSeenOf(detail), details),
          Ensure.that(LastResponse.status(), equals(204)),
        ],
      ),
    ),
  );
  if (watched) {
    await keepingTheSpotlight(async () => {
      const admin = actorCalled('یاشار');
      await admin.attemptsTo(LogInAsPersona('یاشار'));
      await pollForANewAuditEventId(
        admin,
        reference,
        MOVES[move].auditAction,
        entriesBefore,
      );
    });
  }
};

/**
 * «پیش‌فاکتور … تغییر وضعیتی نداشته باشد» — checked, not arranged: the truncated database holds no
 * status record, so the pro-forma reads «در انتظار تأیید» with no history.
 */
export const ensureTheProformaHasNotMoved = async (
  number: string,
): Promise<void> => {
  thatProformaNumber = number;
  const reference = await referenceOfTheProforma(number);
  await performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(detailPath(reference))),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      LastResponse.body<ProformaDetail>().status,
      equals<ProformaStatus>('awaiting'),
    ),
    Ensure.that(
      Question.about(
        'how many moves the pro-forma has',
        async (actor) =>
          (await actor.answer(LastResponse.body<ProformaDetail>())).history
            .length,
      ),
      equals(0),
    ),
  );
};

/**
 * «{persona} و {persona} هر دو پیش‌فاکتور … را (تأییدشده) دیده باشند» — each reads the pro-forma as
 * themselves, finds it in that status where one is stated, and notes what they saw (its status and
 * what ending it would do); a later «تلاش …» of theirs sends it.
 */
export const seeTheProformaAsAPrecondition = async (
  personaNames: readonly string[],
  number: string,
  statusLabel?: string,
): Promise<void> => {
  thatProformaNumber = number;
  const reference = await referenceOfTheProforma(number);
  for (const personaName of personaNames) {
    await keepingTheSpotlight(() =>
      actorCalled(personaName).attemptsTo(
        LogInAsPersona(personaName),
        Send.a(GetRequest.to(detailPath(reference))),
        Ensure.that(LastResponse.status(), equals(200)),
        ...(statusLabel === undefined
          ? []
          : [
              Ensure.that(
                LastResponse.body<ProformaDetail>().status,
                equals(proformaStatusFor(statusLabel)),
              ),
            ]),
        notes<SeenProformaNotes>().set(
          'seenProforma',
          Question.about('the pro-forma seen', async (actor) => ({
            reference,
            ...whatIsSeenOf(
              await actor.answer(LastResponse.body<ProformaDetail>()),
            ),
          })),
        ),
      ),
    );
  }
};

const whatTheActorSaw = async (
  actor: Actor,
  reference: string,
): Promise<SeenProforma | undefined> => {
  if (!(await actor.answer(notes<SeenProformaNotes>().has('seenProforma')))) {
    return undefined;
  }
  const seen = await actor.answer(
    notes<SeenProformaNotes>().get('seenProforma'),
  );
  return seen.reference === reference ? seen : undefined;
};

/**
 * «{actor} تلاش می کند پیش‌فاکتور … را … کند» — the move sent over the API as the actor, logged in
 * afresh. It carries what the actor noted they saw, when they noted it (the concurrency rules),
 * and otherwise what the pro-forma shows now — so the contract's check order
 * (not found → status changed → move not allowed → reason → approval date) refuses it for the
 * reason the scenario names. The answer must be a refusal; which one is judged by the following
 * «پیغام خطای …», reading the actor's last response, which the facts in between leave alone.
 */
export const attemptToMoveTheProforma = async (
  actor: Actor,
  number: string,
  move: ProformaMove,
  details: MoveDetails = {},
): Promise<void> => {
  const reference = await referenceOfTheProforma(number);
  await noteTheObligationsBeforeTheAttempt(reference);
  const seen = (await whatTheActorSaw(actor, reference)) ??
    (await whatIsSeenNowOf(reference)) ?? {
      status: 'awaiting',
      endings: { void: null, close: null },
    };
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    SendTheMove(reference, move, seen, details),
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
  );
  actorCalled(actor.name);
};

/** The details an attempt that is not about the reason sends: a routine one where the move asks. */
export const detailsOfAnAttempt = (move: ProformaMove): MoveDetails =>
  move === 'approve' ? {} : { reason: ROUTINE_REASON };

// ---------------------------------------------------------------------------------------------
// Facts

const ApprovalDateRead = (): QuestionAdapter<string | null> =>
  Question.about('the approval date of the pro-forma read', async (actor) => {
    const { approvalDate } = await actor.answer(
      LastResponse.body<ProformaDetail>(),
    );
    return approvalDate === null ? null : isoDateToJalaliDate(approvalDate);
  });

/**
 * «وضعیت پیش‌فاکتور … «…» (با تاریخ تأیید «…») باشد» / «… همچنان «…» باشد» — read over the API by
 * an observer other than the actor, so a refused actor's last response survives for «پیغام خطای …».
 */
export const ensureTheProformaStatusIs = async (
  number: string,
  statusLabel: string,
  approvalDate?: string,
): Promise<void> => {
  const reference = await referenceOfTheProforma(number);
  await performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(detailPath(reference))),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      LastResponse.body<ProformaDetail>().status,
      equals(proformaStatusFor(statusLabel)),
    ),
    ...(approvalDate === undefined
      ? []
      : [Ensure.that(ApprovalDateRead(), equals<string | null>(approvalDate))]),
  );
};

// ---------------------------------------------------------------------------------------------
// The browser door

/** One fact of the page's `<dl>`, as the Gherkin writes it; `undefined` when it isn't shown. */
const TheFact = (term: string): QuestionAdapter<string | undefined> =>
  Question.about(d`the pro-forma's «${term}»`, async (actor) => {
    const terms = (
      await actor.answer(Text.ofAll(ProformaPage.factTerms()))
    ).map(asTheGherkinWritesIt);
    const values = (
      await actor.answer(Text.ofAll(ProformaPage.factValues()))
    ).map(asTheGherkinWritesIt);
    const index = terms.indexOf(asTheGherkinWritesIt(term));
    return index < 0 ? undefined : values[index];
  });

/** The page has loaded once nothing loads and it states the pro-forma's status. */
const TheProformaPageHasLoaded = () =>
  Question.about('whether the pro-forma page has loaded', async (actor) => {
    const loading = await actor.answer(ProformaPage.loadingIndicator());
    if (await loading.isPresent()) {
      return false;
    }
    const status = await actor.answer(TheFact('وضعیت'));
    return status !== undefined && status !== '';
  });

/**
 * The pro-forma's page, reached the way a person reaches it: the list from the main menu, the
 * «وضعیت» filter on «همه» (a void or closed one is not in the default «باز»), then the number's
 * link — waited for until it names the pro-forma and states its status.
 */
export const OpenTheProforma = (number: string): Task =>
  Task.where(
    d`#actor opens pro-forma ${number}`,
    ViewTheProformaList.withTheStatusFilter('همه'),
    WaitUntil(ProformasPage.proformaLink(number), isVisible()),
    Click.on(ProformasPage.proformaLink(number)),
    WaitUntil(ProformaPage.heading(number), isVisible()),
    WaitUntil(TheProformaPageHasLoaded(), isTrue()),
    Interaction.where('#actor notes the pro-forma page is open', () =>
      theFinancePageOpenedIs('proforma'),
    ),
  );

/**
 * A move's dialog has been answered once it has closed (taken), or shows its alert or a field error
 * (refused). Five seconds of silence throw: no following step may judge a move whose answer never
 * came.
 */
export const WaitForTheMoveDialogToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the move dialog to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        if ((await actor.answer(ProformaPage.dialogs().count())) === 0) {
          return;
        }
        if (await theOpenDialogShowsAnAlert(actor)) {
          return;
        }
        for (const error of await actor.answer(ProformaPage.fieldErrors())) {
          if (await error.isVisible()) {
            return;
          }
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw new Error(
        'The pro-forma move dialog was not answered within 5 s: it is still open and shows ' +
          'neither an error nor an alert.',
      );
    },
  );

/** The move was taken: its dialog closed — or the failure says what the dialog said instead. */
export const EnsureTheMoveDialogClosed = (): Interaction =>
  Interaction.where('#actor ensures the move was taken', async (actor) => {
    if ((await actor.answer(ProformaPage.dialogs().count())) === 0) {
      return;
    }
    const alert = await actor.answer(OpenDialog.alert());
    const said = (await alert.isPresent())
      ? await actor.answer(Text.of(OpenDialog.alert()))
      : '(no alert; a field error)';
    throw new Error(`The move was refused; the dialog said: ${said}`);
  });

/**
 * What the page must say once the move is taken (it re-reads the pro-forma): approve — «تأییدشده»
 * with the date chosen, today where none was; step back «در انتظار تأیید»; void «باطل»; close
 * «مختومه»; reopen — whichever status came before, so neither «باطل» nor «مختومه».
 */
const EnsureThePageShowsTheMove = (
  move: ProformaMove,
  details: MoveDetails,
): Activity[] => {
  const shown = (status: ProformaStatus) =>
    equals<string | undefined>(asTheGherkinWritesIt(labelOf(status)));
  switch (move) {
    case 'approve':
      return [
        WaitUntil(TheFact('وضعیت'), shown('approved')),
        WaitUntil(
          TheFact('تاریخ تأیید'),
          equals<string | undefined>(
            details.approvalDate ?? tehranJalaliDateOf(systemClock.now()),
          ),
        ),
      ];
    case 'step-back':
      return [WaitUntil(TheFact('وضعیت'), shown('awaiting'))];
    case 'void':
      return [WaitUntil(TheFact('وضعیت'), shown('void'))];
    case 'close':
      return [WaitUntil(TheFact('وضعیت'), shown('closed'))];
    case 'reopen':
      return [
        WaitUntil(TheFact('وضعیت'), or(shown('awaiting'), shown('approved'))),
      ];
  }
};

const OpenTheMoveDialog = (number: string, move: ProformaMove): Task =>
  Task.where(
    d`#actor opens the "${move}" dialog of pro-forma ${number}`,
    OpenTheProforma(number),
    WaitUntil(ProformaPage.moveButton(MOVES[move].button), isVisible()),
    Click.on(ProformaPage.moveButton(MOVES[move].button)),
    WaitUntil(
      move === 'approve'
        ? ProformaPage.approvalDialog()
        : ProformaPage.openDialog(),
      isVisible(),
    ),
  );

const MakeTheMoveOnThePage = (
  number: string,
  move: ProformaMove,
  details: MoveDetails,
): Task =>
  Task.where(
    d`#actor makes the "${move}" move on pro-forma ${number}'s page`,
    OpenTheMoveDialog(number, move),
    ...(details.approvalDate !== undefined
      ? [
          PickJalaliDateTime.dateOf(details.approvalDate).in(
            ProformaPage.approvalDateField(),
          ),
        ]
      : []),
    ...(details.reason !== undefined
      ? [Enter.theValue(details.reason).into(ProformaPage.reasonField())]
      : []),
    Click.on(ProformaPage.submitButton()),
    WaitForTheMoveDialogToBeAnswered(),
    EnsureTheMoveDialogClosed(),
    ...EnsureThePageShowsTheMove(move, details),
  );

/**
 * «{actor} پیش‌فاکتور … را (بدون تعیین تاریخ / با تاریخ تأیید …) تأیید می کند», «… را با دلیل …
 * باطل می کند», … — through the pro-forma's page: its move button, the dialog filled (an approval
 * date picked from the calendar only when the Gherkin names one, the default being today; a reason
 * typed into «دلیل»), «ثبت», and the page then states the new status.
 */
export const moveTheProformaOnItsPage = async (
  actor: Actor,
  number: string,
  move: ProformaMove,
  details: MoveDetails = {},
): Promise<void> => {
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    MakeTheMoveOnThePage(number, move, details),
  );
  actorCalled(actor.name);
};

/** «{actor} ابطال پیش‌فاکتور … را آغاز می کند» — the move's dialog, left open for the `Then`s. */
export const startTheMoveOnItsPage = async (
  actor: Actor,
  number: string,
  move: ProformaMove,
): Promise<void> => {
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    OpenTheMoveDialog(number, move),
  );
  actorCalled(actor.name);
};

/** «{actor} پیش‌فاکتور … را مشاهده می کند» — the pro-forma's page, open for the `Then`s to read. */
export const viewTheProforma = async (
  actor: Actor,
  number: string,
): Promise<void> => {
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    OpenTheProforma(number),
  );
  actorCalled(actor.name);
};

/** The move buttons the page offers, in the contract's order, by label. */
const TheMovesOffered = (): QuestionAdapter<string[]> =>
  Question.about('the moves the pro-forma page offers', async (actor) => {
    const offered: string[] = [];
    for (const move of MOVE_ORDER) {
      const count = await actor.answer(
        ProformaPage.moveButtons(MOVES[move].button).count(),
      );
      if (count > 0) {
        offered.push(MOVES[move].button);
      }
    }
    return offered;
  });

/** «اقدامات مجاز آن «A، B» باشد» — exactly these move buttons on the page viewed. */
export const EnsureTheMovesOfferedAre = (labels: readonly string[]): Task =>
  Task.where(
    d`#actor ensures the moves offered are ${labels.join('، ')}`,
    Ensure.that(TheMovesOffered(), equals([...labels])),
  );

/**
 * The flags as design §5.2 labels them, then area 2's two, area 3's two and area 4's one (their pinned
 * contracts); an item on the page is its label, then its fix.
 */
const FLAG_LABELS = [
  'اطلاعات ناقص: تاریخ اعتبار ثبت نشده',
  'مشتری بدون کد تفصیلی',
  'نزدیک به پایان اعتبار',
  'منقضی',
  'شرایط تسویه ناقص',
  'مغایرت مبلغ با تعهدات',
  // Area 3's (its pinned contract).
  'فاکتور تبدیل‌نشده',
  'مغایرت فاکتور',
  // Area 4's (its pinned contract).
  'مغایرت مشتری',
].map(asTheGherkinWritesIt);

const TheWarningsShown = (): QuestionAdapter<string[]> =>
  Question.about('the warnings the pro-forma page shows', async (actor) => {
    if ((await actor.answer(ProformaPage.warningsRegions().count())) === 0) {
      return [];
    }
    return (await actor.answer(Text.ofAll(ProformaPage.warningItems())))
      .map(asTheGherkinWritesIt)
      .map(
        (item) => FLAG_LABELS.find((label) => item.startsWith(label)) ?? item,
      );
  });

/** «هشدارهای آن «…» باشد» — exactly these flags on the page viewed, in order; «-» is none. */
export const EnsureTheWarningsAre = (labels: readonly string[]): Task =>
  Task.where(
    d`#actor ensures the pro-forma's warnings are ${labels.join('، ') || 'none'}`,
    Ensure.that(TheWarningsShown(), equals(labels.map(asTheGherkinWritesIt))),
  );

const USER = 'کاربر';

/** A Gherkin history row as the page would write it: «کاربر» is the name the system stores. */
const historyRowAsShown = (
  row: Record<string, string>,
  columns: readonly string[],
): Record<string, string> =>
  Object.fromEntries(
    columns.map((column) => [
      column,
      asTheGherkinWritesIt(
        column === USER ? realNameFor(row[column]) : row[column],
      ),
    ]),
  );

/** The history table's rows, each keyed by its header, only the columns named. */
const TheHistoryRows = (
  columns: readonly string[],
): QuestionAdapter<Record<string, string>[]> =>
  Question.about("the pro-forma's history", async (actor) => {
    const headers = (
      await actor.answer(Text.ofAll(ProformaPage.historyHeaders()))
    ).map(asTheGherkinWritesIt);
    const read: Record<string, string>[] = [];
    for (const row of await actor.answer(ProformaPage.historyRows())) {
      const cells = (
        await actor.answer(Text.ofAll(ProformaPage.historyCells().of(row)))
      ).map(asTheGherkinWritesIt);
      read.push(
        Object.fromEntries(
          columns.map((column) => {
            const index = headers.indexOf(asTheGherkinWritesIt(column));
            return [column, index < 0 ? '(ستون نیست)' : (cells[index] ?? '')];
          }),
        ),
      );
    }
    return read;
  });

/**
 * «سابقه آن از جدیدترین به قدیمی ترین به صورت زیر باشد» — the page's «سابقه» table, exactly these
 * rows in this order, on the columns the Gherkin names; «کاربر» is the name the system stores for
 * the persona, and «-» is what the page writes for an empty cell.
 */
export const EnsureTheHistoryIs = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the pro-forma's history has ${expected.length} moves`,
    Ensure.that(
      TheHistoryRows(columns),
      equals(expected.map((row) => historyRowAsShown(row, columns))),
    ),
  );
};

/**
 * «سابقه پیش‌فاکتور … شامل "…" با دلیل "…" باشد» — one such entry on that pro-forma's page, with
 * that reason. The page already open is read as it stands; another pro-forma's is opened first.
 */
export const EnsureTheHistoryOfTheProformaHas = (
  number: string,
  change: string,
  reason: string,
): Task =>
  Task.where(
    d`#actor ensures the history of pro-forma ${number} has «${change}»`,
    taskDependingOn(
      `#actor turns to pro-forma ${number}'s page`,
      Question.about('whether that page is open', async (actor) =>
        (await actor.answer(ProformaPage.heading(number))).isPresent(),
      ),
      (open) => (open ? [] : [OpenTheProforma(number)]),
    ),
    Ensure.that(
      Question.about(d`the reason given for «${change}»`, async (actor) =>
        (await actor.answer(TheHistoryRows(['تغییر', 'دلیل'])))
          .filter((row) => row['تغییر'] === asTheGherkinWritesIt(change))
          .map((row) => row['دلیل']),
      ),
      equals([asTheGherkinWritesIt(reason)]),
    ),
  );

/**
 * «سابقه آن از جدیدترین به قدیمی ترین با ردیف‌های زیر شروع شود» (area 3) — the page's «سابقه»
 * table opens with exactly these rows, in this order; older rows after them are not compared.
 */
export const EnsureTheHistoryStartsWith = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the pro-forma's history starts with ${expected.length} moves`,
    Ensure.that(
      Question.about("the pro-forma's newest moves", async (actor) =>
        (await actor.answer(TheHistoryRows(columns))).slice(0, expected.length),
      ),
      equals(expected.map((row) => historyRowAsShown(row, columns))),
    ),
  );
};
