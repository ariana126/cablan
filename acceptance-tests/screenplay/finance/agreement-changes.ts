import {
  Activity,
  Actor,
  actorCalled,
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import {
  Ensure,
  equals,
  includes,
  isGreaterThan,
  isPresent,
  isTrue,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { Click, Enter, isVisible, Text, Value } from '@serenity-js/web';
import { isGone } from '../common/is-gone';
import {
  behindTheScenesAsTheSystemAdmin,
  performAsAnObserverOtherThanTheActor,
  readAsTheSystemAdmin,
} from '../common/observer';
import { LogInAsPersona } from '../common/personas';
import { WaitUntil } from '../common/polling';
import {
  EnsureProblemDetail,
  ProblemDetailBody,
} from '../common/problem-detail';
import { keepingTheSpotlight } from '../common/spotlight';
import { escapedForARegExp } from '../common/text-patterns';
import {
  LinkDialog,
  ProformaLinks,
  ProformaPage,
  ProformaSettlement,
} from '../ui/proforma-page';
import { SelectsPage } from '../ui/selects';
import {
  detailPath,
  EndingView,
  EnsureTheMoveDialogClosed,
  expectedAmountsOf,
  OpenTheProforma,
  ProformaStatus,
  referenceOfTheProforma,
  rememberThatProforma,
  WaitForTheMoveDialogToBeAnswered,
} from './proforma-status';
import { actAsTheActor, read, TheRowsOf } from './receipts-and-credit';
import {
  AMOUNT_KIND_OPTIONS,
  DUE_BASIS_OPTIONS,
  EnsureTheDialogClosed,
  onTheColumns,
  OpenTheTermsDialog,
  WaitForTheDialogToBeAnswered,
} from './settlement-terms';

/**
 * Domain layer for agreement-changes.feature (finance area 7b, issue #187; design
 * `docs/superpowers/specs/2026-12-22-finance-agreement-changes-design.md`, HTTP and UI contract pinned
 * in `docs/superpowers/plans/2026-12-22-finance-agreement-changes.md`). Voiding, closing and reopening
 * are area 1's (`proforma-status.ts`), money is area 4's; what is here is the links between
 * pro-formas and what the dialogs say an ending does.
 *
 * Doors: links already recorded and «تلاش …» over HTTP (`POST finance/proformas/:reference/link`);
 * recording and removing one, and everything the pages and dialogs show, through the pro-forma page;
 * whether a pro-forma has a link, over HTTP read by an observer other than the actor.
 */

export type LinkKind = 'replacement' | 'add-on';

const DIALOGS: Record<LinkKind, LinkDialog> = {
  replacement: 'ثبت جایگزینی',
  'add-on': 'ثبت الحاقیه',
};

interface LinkedProforma {
  status: ProformaStatus;
  version: number;
  /** Its own link in force. */
  link: unknown;
  /** The links in force of other pro-formas that point at it. */
  linkedFrom: { kind: LinkKind; reference: string }[];
}

interface LinkCandidate {
  reference: string;
  status: ProformaStatus;
  replacement: { ending: EndingView | null };
}

// ---------------------------------------------------------------------------------------------
// The API door

const SendTheLink = (
  kind: LinkKind,
  holder: { reference: string; version: number },
  target: {
    reference: string;
    status: ProformaStatus;
    ending: EndingView | null;
  },
  reason?: string,
): Activity =>
  Send.a(
    PostRequest.to(`${detailPath(holder.reference)}/link`).with({
      kind,
      targetReference: target.reference,
      expectedVersion: holder.version,
      expectedTargetStatus: target.status,
      ...(kind === 'replacement' ? expectedAmountsOf(target.ending) : {}),
      ...(reason !== undefined ? { reason } : {}),
    }),
  );

const candidatesPath = (reference: string) =>
  `${detailPath(reference)}/link-candidates`;

/**
 * «{persona} پیش‌فاکتور … را (با دلیل …) جایگزین / الحاقیه پیش‌فاکتور … ثبت کرده باشد» — as the
 * persona, logged in afresh: the new pro-forma's version and what replacing the other one would do
 * are read first and sent back, and the link must be taken (204).
 */
export const linkAsAPrecondition = async (
  personaName: string,
  kind: LinkKind,
  number: string,
  otherNumber: string,
  reason?: string,
): Promise<void> => {
  rememberThatProforma(number);
  const reference = await referenceOfTheProforma(number);
  const other = await referenceOfTheProforma(otherNumber);
  await keepingTheSpotlight(async () => {
    const persona = actorCalled(personaName);
    await persona.attemptsTo(
      LogInAsPersona(personaName),
      Send.a(GetRequest.to(detailPath(reference))),
      Ensure.that(LastResponse.status(), equals(200)),
    );
    const { version } = await persona.answer(
      LastResponse.body<LinkedProforma>(),
    );
    await persona.attemptsTo(
      Send.a(GetRequest.to(candidatesPath(reference))),
      Ensure.that(LastResponse.status(), equals(200)),
    );
    const { items } = await persona.answer(
      LastResponse.body<{ items: LinkCandidate[] }>(),
    );
    const candidate = items.find((item) => item.reference === other);
    if (!candidate) {
      throw new Error(
        `Pro-forma ${otherNumber} is not among those ${number} can be linked to.`,
      );
    }
    await persona.attemptsTo(
      SendTheLink(
        kind,
        { reference, version },
        {
          reference: other,
          status: candidate.status,
          ending: candidate.replacement.ending,
        },
        reason,
      ),
      Ensure.that(LastResponse.status(), equals(204)),
    );
  });
};

/** What the last attempt found before it was made, by reference. Reset before every scenario. */
const before = new Map<string, LinkedProforma>();

export const forgetTheLinksNoted = (): void => before.clear();

/** What replacing the pro-forma would do; `null` when it isn't offered (another customer's). */
const endingOfReplacing = (
  reference: string,
  other: string,
): Promise<EndingView | null> =>
  behindTheScenesAsTheSystemAdmin(async (admin) => {
    await admin.attemptsTo(Send.a(GetRequest.to(candidatesPath(reference))));
    if ((await admin.answer(LastResponse.status())) !== 200) {
      return null;
    }
    const { items } = await admin.answer(
      LastResponse.body<{ items: LinkCandidate[] }>(),
    );
    return (
      items.find((item) => item.reference === other)?.replacement.ending ?? null
    );
  });

/**
 * «{actor} تلاش می کند پیش‌فاکتور … را … جایگزین / الحاقیه پیش‌فاکتور … ثبت کند» — as the actor,
 * logged in afresh, with everything else as it stands now, so only the check the scenario names can
 * refuse. It must be refused; «پیغام خطای …» says how. Both pro-formas are noted first.
 */
export const attemptToLink = async (
  actor: Actor,
  kind: LinkKind,
  number: string,
  otherNumber: string,
  reason?: string,
): Promise<void> => {
  const reference = await referenceOfTheProforma(number);
  const other = await referenceOfTheProforma(otherNumber);
  const holder = await readAsTheSystemAdmin<LinkedProforma>(
    detailPath(reference),
  );
  const target = await readAsTheSystemAdmin<LinkedProforma>(detailPath(other));
  before.set(reference, holder);
  before.set(other, target);
  const ending =
    kind === 'replacement' ? await endingOfReplacing(reference, other) : null;
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    SendTheLink(
      kind,
      { reference, version: holder.version },
      { reference: other, status: target.status, ending },
      reason,
    ),
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
  );
  actorCalled(actor.name);
};

const REFUSALS: Record<string, string> = {
  'ابتدا فاکتورهای این پیش‌فاکتور را تبدیل کنید.':
    'proforma-has-unconverted-invoices',
  'چک برگشتی این پیش‌فاکتور هنوز وصول نشده است؛ ابتدا آن را به پرداخت‌نشده برگردانید.':
    'proforma-cheque-bounced',
  'دریافتی‌ها یا تعهدات این پیش‌فاکتور تغییر کرده است؛ دوباره ببینید.':
    'proforma-ending-changed',
  'این پیش‌فاکتور جایگزین شده است؛ ابتدا پیوند جایگزینی را حذف کنید.':
    'proforma-replaced',
  'پیش‌فاکتور قبلی برای مشتری دیگری است.':
    'linked-proforma-of-another-customer',
  'این دو پیش‌فاکتور از قبل به هم پیوند دارند.': 'proforma-link-circular',
  'پیش‌فاکتور قبلی از پیش جایگزین شده است.': 'proforma-already-replaced',
  'برای پیش‌فاکتور باطل الحاقیه ثبت نمی شود.': 'proforma-void',
};

export const AGREEMENT_REFUSAL_SENTENCES = Object.keys(REFUSALS);

/** «پیغام خطای "…" نشان داده شود»: that conflict, in those words. */
export const EnsureTheAgreementRefusalSays = (sentence: string): Task =>
  Task.where(
    d`#actor ensures the refusal says «${sentence}»`,
    EnsureProblemDetail(409, REFUSALS[sentence]),
    Ensure.that(
      LastResponse.body<ProblemDetailBody>().as((body) =>
        read(body.detail ?? ''),
      ),
      equals(read(sentence)),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Facts — over HTTP, read by an observer other than the actor

const readTheLinkedProforma = async (
  number: string,
  description: string,
  answer: (proforma: LinkedProforma) => unknown,
  expected: (reference: string) => unknown,
): Promise<void> => {
  const reference = await referenceOfTheProforma(number);
  await performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(detailPath(reference))),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      Question.about(description, async (actor) =>
        answer(await actor.answer(LastResponse.body<LinkedProforma>())),
      ),
      equals(expected(reference)),
    ),
  );
};

/**
 * «پیش‌فاکتور … پیوندی نداشته باشد» — no link of its own, and none pointing at it beyond those
 * there before an attempt: in the circular example the other pro-forma is already an add-on of it.
 */
export const ensureTheProformaHasNoLink = (number: string): Promise<void> => {
  const pointingAtIt = (proforma?: LinkedProforma) =>
    (proforma?.linkedFrom ?? []).map(({ kind, reference }) => ({
      kind,
      reference,
    }));
  return readTheLinkedProforma(
    number,
    'the links of the pro-forma',
    (proforma) => ({
      own: proforma.link,
      pointingAtIt: pointingAtIt(proforma),
    }),
    (reference) => ({
      own: null,
      pointingAtIt: pointingAtIt(before.get(reference)),
    }),
  );
};

/** «وضعیت پیش‌فاکتور … تغییری نکرده باشد» — what it was before the attempt. */
export const ensureTheStatusHasNotChanged = (number: string): Promise<void> =>
  readTheLinkedProforma(
    number,
    'the status of the pro-forma',
    (proforma) => proforma.status,
    (reference) => {
      const noted = before.get(reference);
      if (!noted) {
        throw new Error(
          `No «تلاش …» of this scenario noted the status of pro-forma ${number}.`,
        );
      }
      return noted.status;
    },
  );

// ---------------------------------------------------------------------------------------------
// The browser door — recording and removing a link

const ChooseTheOtherProforma = (kind: LinkKind, number: string): Task =>
  Task.where(
    d`#actor chooses pro-forma ${number}`,
    WaitUntil(ProformaLinks.otherProformaSelect(DIALOGS[kind]), isPresent()),
    Click.on(ProformaLinks.otherProformaSelect(DIALOGS[kind])),
    WaitUntil(ProformaLinks.otherProformaOption(number), isPresent()),
    Click.on(ProformaLinks.otherProformaOption(number)),
    WaitUntil(SelectsPage.openList(), isGone()),
  );

const StartTheLink = (
  kind: LinkKind,
  number: string,
  otherNumber: string,
): Task =>
  Task.where(
    d`#actor starts linking pro-forma ${number} to ${otherNumber}`,
    OpenTheProforma(number),
    WaitUntil(ProformaLinks.recordButton(DIALOGS[kind]), isPresent()),
    Click.on(ProformaLinks.recordButton(DIALOGS[kind])),
    WaitUntil(ProformaLinks.dialog(DIALOGS[kind]), isVisible()),
    ChooseTheOtherProforma(kind, otherNumber),
  );

/** «{actor} ثبت جایگزینی پیش‌فاکتور … را با پیش‌فاکتور قبلی … آغاز می کند» — the dialog left open. */
export const startTheReplacementOnThePage = (
  actor: Actor,
  number: string,
  otherNumber: string,
): Promise<void> =>
  actAsTheActor(
    actor,
    d`#actor starts replacing pro-forma ${otherNumber}`,
    StartTheLink('replacement', number, otherNumber),
  );

/**
 * «{actor} پیش‌فاکتور … را (با دلیل …) جایگزین / الحاقیه پیش‌فاکتور … ثبت می کند» — the dialog must
 * close and the page list the link.
 */
export const linkOnThePage = (
  actor: Actor,
  kind: LinkKind,
  number: string,
  otherNumber: string,
  reason?: string,
): Promise<void> => {
  const name = DIALOGS[kind];
  const dialog = () => ProformaLinks.dialog(name);
  return actAsTheActor(
    actor,
    d`#actor links pro-forma ${number} to ${otherNumber}`,
    StartTheLink(kind, number, otherNumber),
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
      TheLinkTexts().as((texts) => texts.join('\n')),
      includes(
        read(
          kind === 'replacement'
            ? `جایگزین پیش‌فاکتور ${otherNumber}`
            : `الحاقیه پیش‌فاکتور ${otherNumber}`,
        ),
      ),
    ),
  );
};

/**
 * «{actor} پیوند پیش‌فاکتور … را با دلیل … حذف می کند», «{actor} از صفحه پیش‌فاکتور … پیوند جایگزینی
 * را با دلیل … حذف می کند» — from that pro-forma's page, whichever end of the link it is.
 *
 * ASSUMPTION: «حذف پیوند …» opens a dialog with «دلیل» and «ثبت», like area 1's moves; the contract
 * doesn't name it, so it is reached as the open dialog.
 */
export const removeTheLinkOnThePage = (
  actor: Actor,
  number: string,
  reason: string,
): Promise<void> =>
  actAsTheActor(
    actor,
    d`#actor removes the link on pro-forma ${number}'s page`,
    OpenTheProforma(number),
    WaitUntil(ProformaLinks.removeButton(), isPresent()),
    Click.on(ProformaLinks.removeButton()),
    WaitUntil(ProformaPage.openDialog(), isVisible()),
    Enter.theValue(reason).into(ProformaPage.reasonField()),
    Click.on(ProformaPage.submitButton()),
    WaitForTheMoveDialogToBeAnswered(),
    EnsureTheMoveDialogClosed(),
    WaitUntil(ProformaLinks.removeButton(), isGone()),
  );

// ---------------------------------------------------------------------------------------------
// The browser door — what the page and its dialogs say

const TheLinkTexts = (): QuestionAdapter<string[]> =>
  Question.about('the links the page lists', async (actor) =>
    (await actor.answer(Text.ofAll(ProformaLinks.items()))).map(read),
  );

/**
 * What is left of a link's text once `parts` are taken out: its reason, the removal button, icon
 * ligatures and punctuation aside. A part that isn't there leaves its absence in the answer.
 */
const reasonLeftIn = (text: string, parts: readonly string[]): string => {
  let rest = text;
  for (const part of parts) {
    if (!rest.includes(part)) {
      return `(«${part}» not in «${text}»)`;
    }
    rest = rest.replace(part, ' ');
  }
  const reason = rest
    .replace(/حذف پیوند( \d+)?/, ' ')
    .replace(/دلیل ?:/, ' ')
    .replace(/[a-z_]+/g, ' ')
    .replace(/[()«»·:—–-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return reason === '' ? '-' : reason;
};

/** «پیوندهای آن به صورت زیر باشد» — exactly these links on the page viewed, in order. */
export const EnsureTheLinksShownAre = (
  expected: readonly Record<string, string>[],
): Task =>
  Task.where(
    d`#actor ensures the page lists ${expected.length} links`,
    Ensure.that(
      Question.about('the reason each link gives', async (actor) =>
        (await actor.answer(TheLinkTexts())).map((text, index) =>
          expected[index] === undefined
            ? text
            : reasonLeftIn(text, [
                read(expected[index]['پیوند']),
                read(expected[index]['وضعیت']),
              ]),
        ),
      ),
      equals(expected.map((row) => read(row['دلیل']))),
    ),
  );

/** The open dialog's text, or the page's when none is open. */
const WhatIsSaid = (): QuestionAdapter<string> =>
  Question.about('what the page says', async (actor) => {
    const dialogs = await actor.answer(ProformaPage.dialogs().count());
    return read(
      await actor.answer(
        Text.of(
          dialogs > 0 ? ProformaPage.openDialog() : ProformaLinks.content(),
        ),
      ),
    );
  });

/** «"…" نشان داده شود», «هشدار "…" نشان داده شود» — a sentence of the open dialog, or of the page. */
export const EnsureItIsSaid = (sentence: string): Task =>
  Task.where(
    d`#actor ensures the page says «${sentence}»`,
    WaitUntil(WhatIsSaid(), includes(read(sentence))),
  );

/** «اثر بر پیش‌پرداخت به صورت زیر باشد» — the open dialog's table, exactly. */
export const EnsureTheEndingShownIs = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    '#actor ensures the dialog shows what ending the pro-forma does',
    WaitUntil(ProformaLinks.endingRows().first(), isPresent()),
    Ensure.that(
      TheRowsOf(
        'the effect on the prepayment',
        ProformaLinks.endingHeaders(),
        ProformaLinks.endingRows(),
        ProformaLinks.endingCells,
        columns,
      ),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/** «جزئیات پیش‌پرداخت آن شامل "…" باشد» — the page's «تعهدات» section says it. */
export const EnsureThePrepaymentDetailsSay = (text: string): Task =>
  Task.where(
    d`#actor ensures the obligation details say «${text}»`,
    Ensure.that(
      Text.of(ProformaSettlement.section('تعهدات')).as((said) =>
        new RegExp(`${escapedForARegExp(read(text))}(?![0-9,])`).test(
          read(said),
        ),
      ),
      isTrue(),
    ),
  );

// ---------------------------------------------------------------------------------------------
// The browser door — an add-on's proposed terms

/** «{actor} ویرایش شرایط تسویه پیش‌فاکتور … را آغاز می کند» — the dialog left open. */
export const startEditingTheTerms = (
  actor: Actor,
  number: string,
): Promise<void> =>
  actAsTheActor(
    actor,
    d`#actor starts editing the terms of pro-forma ${number}`,
    ...OpenTheTermsDialog(number),
    Interaction.where('#actor names the pro-forma', () =>
      rememberThatProforma(number),
    ),
  );

/** One row of the open terms dialog, as the Gherkin writes a term. */
const TheTermRow = (
  position: number,
): QuestionAdapter<Record<string, string>> =>
  Question.about(
    d`term row ${position}`,
    async (actor): Promise<Record<string, string>> => {
      const chosen = async (
        select: ReturnType<typeof ProformaSettlement.termTypeSelect>,
      ) => read(await actor.answer(Text.of(select)));
      const typed = async (
        field: ReturnType<typeof ProformaSettlement.dueDaysField>,
      ) => read(await actor.answer(Value.of(field))).replace(/,/g, '');

      const amount = async (): Promise<string> => {
        const kind = await chosen(
          ProformaSettlement.amountKindSelect(position),
        );
        switch (kind) {
          case read(AMOUNT_KIND_OPTIONS.fixed):
            return `${await typed(ProformaSettlement.amountField(position, 'مبلغ (ریال)'))} ریال`;
          case read(AMOUNT_KIND_OPTIONS.percentage):
            return `${await typed(ProformaSettlement.amountField(position, 'درصد'))} درصد`;
          default:
            return kind;
        }
      };
      const due = async (): Promise<string> => {
        const basis = await chosen(ProformaSettlement.dueBasisSelect(position));
        if (basis === read(DUE_BASIS_OPTIONS.date)) {
          return `تاریخ ${await typed(ProformaSettlement.dueDateField(position).dateInput())}`;
        }
        const after = `${await typed(ProformaSettlement.dueDaysField(position))} روز ${basis}`;
        if (basis === read(DUE_BASIS_OPTIONS['after-approval'])) {
          return after;
        }
        const delivery = await chosen(
          ProformaSettlement.dueDeliverySelect(position),
        );
        return `${after} ${delivery.replace('تحویل', '').trim()}`;
      };

      return {
        نوع: await chosen(ProformaSettlement.termTypeSelect(position)),
        مبلغ: await amount(),
        'روش پرداخت': await chosen(ProformaSettlement.methodsSelect(position)),
        سررسید: await due(),
      };
    },
  );

/** «شرایط پیشنهادی به صورت زیر باشد» — exactly the rows the terms dialog opened with. */
export const EnsureTheProposedTermsAre = (
  expected: readonly Record<string, string>[],
): Task =>
  Task.where(
    d`#actor ensures ${expected.length} terms are proposed`,
    Ensure.that(
      Question.about('the proposed terms', async (actor) => {
        const count = await actor.answer(ProformaSettlement.termRows().count());
        const rows: Record<string, string>[] = [];
        for (let position = 1; position <= count; position += 1) {
          rows.push(await actor.answer(TheTermRow(position)));
        }
        return rows;
      }),
      equals(onTheColumns(expected, ['نوع', 'مبلغ', 'روش پرداخت', 'سررسید'])),
    ),
  );
