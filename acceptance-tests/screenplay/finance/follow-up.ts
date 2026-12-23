import {
  Activity,
  Actor,
  Check,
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
  includes,
  isPresent,
  isTrue,
  not,
} from '@serenity-js/assertions';
import { Attribute, Click, isVisible, Text, Value } from '@serenity-js/web';
import { ChooseFromSelect } from '../common/choose-from-select';
import { hasVanished, isGone } from '../common/is-gone';
import { WaitUntil } from '../common/polling';
import { ChooseFromSearchableSelect } from '../common/searchable-select';
import { taskDependingOn } from '../common/task-depending-on';
import { TextsAtOnce } from '../common/texts-at-once';
import { OpenFromTheMainMenu } from '../home/main-menu-access';
import { FollowUpsPage } from '../ui/follow-ups-page';
import { attemptToView, Row, theColumn } from './page-reading';
import { actAsTheActor, read, RowsAtOnce } from './receipts-and-credit';
import { onTheColumns } from './settlement-terms';

/**
 * Domain layer for follow-up.feature (finance area 8, issue #188; design
 * `docs/superpowers/specs/2026-12-22-finance-follow-up-design.md`, contract pinned in the plan of the
 * same date).
 *
 * Doors: everything the page shows through the browser; «تلاش …» over HTTP as the actor. Every
 * precondition is an earlier area's.
 *
 * Only an open group's rows can be read, and opening one may close another, so a group is opened and
 * read before the next (`ReadTheGroups`) and what it showed is noted on the actor's notepad.
 */

const GROUP = 'گروه';
const COUNT = 'تعداد';
const AMOUNT = 'مبلغ';
const DESCRIPTION = 'شرح';

/** The groups in the page's fixed order, by the contract's labels. */
const GROUPS = [
  'چک برگشتی',
  'تعهد قطعی سررسیدگذشته',
  'پیش‌بینی سررسیدگذشته',
  'مغایرت پیش‌فاکتور',
  'مغایرت فاکتور',
  'مغایرت دریافت',
  'مغایرت چک',
  'مغایرت مرجوعی',
  'پیش‌فاکتور یافت نشد',
  'مرجوعی تعیین‌تکلیف‌نشده',
  'فاکتور تبدیل‌نشده',
  'شرایط تسویه ناقص',
  'فاکتور بدون شرایط تسویه',
  'دریافت تخصیص‌نیافته',
  'پیش‌فاکتور منقضی',
  'پیش‌فاکتور نزدیک به پایان اعتبار',
  'چک برگشتی در انتظار وصول',
  'مشتری بدون کد تفصیلی',
  'تاریخ اعتبار ثبت‌نشده',
  'مرجوعی فاکتور پیش از شروع',
];

/** The label as the page writes it, from either writing of it; an unknown one fails. */
const groupNamed = (text: string): string => {
  const label = GROUPS.find((known) => read(known) === read(text));
  if (label === undefined) {
    throw new Error(`"${text}" is no group of the follow-ups.`);
  }
  return label;
};

interface GroupShown {
  label: string;
  count: number;
  amount: string;
}

const groupTitled = (title: string): GroupShown => {
  const [, label, count, amount] =
    /^(.+): ?(\d+) مورد، ([\d,]+(?= ریال$)|—)(?: ریال)?$/.exec(read(title)) ??
    [];
  if (label === undefined) {
    throw new Error(
      `"${title}" is no title of a group («<label>: <count> مورد، <amount> ریال»).`,
    );
  }
  return { label: groupNamed(label), count: Number(count), amount };
};

const TheGroupsShown = (): QuestionAdapter<GroupShown[]> =>
  Question.about('the groups of follow-ups', async (actor) =>
    (await actor.answer(TextsAtOnce(FollowUpsPage.everyGroupTitle()))).map(
      groupTitled,
    ),
  );

const TheLabelsShown = (): QuestionAdapter<string[]> =>
  Question.about('the labels of the groups', async (actor) =>
    (await actor.answer(TheGroupsShown())).map(({ label }) => label),
  );

/** Nothing is loading, and groups, the «nothing» message or a refusal are on screen. */
const ThePageHasLoaded = () =>
  Question.about(
    'whether the follow-ups have loaded',
    async (actor) =>
      (await hasVanished(actor, FollowUpsPage.loadingIndicator())) &&
      ((await actor.answer(TextsAtOnce(FollowUpsPage.everyGroupTitle())))
        .length > 0 ||
        !(await hasVanished(actor, FollowUpsPage.nothingMessage())) ||
        !(await hasVanished(actor, FollowUpsPage.alert()))),
  );

// ---------------------------------------------------------------------------------------------
// Viewing

/** The page from the main menu, answered and without a refusal, so that "no group" means none. */
const OpenTheFollowUps = (): Task =>
  Task.where(
    '#actor opens the follow-ups from the main menu',
    OpenFromTheMainMenu.thePage('پیگیری‌ها'),
    WaitUntil(FollowUpsPage.heading(), isVisible()),
    WaitUntil(ThePageHasLoaded(), isTrue()),
    Ensure.that(FollowUpsPage.alert(), isGone()),
  );

const viewTheFollowUps = (
  actor: Actor,
  ...filtering: Activity[]
): Promise<void> =>
  actAsTheActor(
    actor,
    '#actor views the follow-ups',
    OpenTheFollowUps(),
    ...filtering,
  );

export const viewEveryFollowUp = (actor: Actor): Promise<void> =>
  viewTheFollowUps(actor);

export const viewTheFollowUpsOfTheCustomer = (
  actor: Actor,
  name: string,
): Promise<void> =>
  viewTheFollowUps(
    actor,
    ChooseFromSearchableSelect(
      FollowUpsPage.customerField(),
      name,
      FollowUpsPage.customerOption(name),
    ),
    WaitUntil(
      Value.of(FollowUpsPage.customerField()).as(read),
      includes(read(name)),
    ),
  );

/** The chosen kind's group is then the only one. */
export const viewTheFollowUpsOfTheKind = (
  actor: Actor,
  kind: string,
): Promise<void> =>
  viewTheFollowUps(
    actor,
    ChooseFromSelect(FollowUpsPage.kindSelect(), groupNamed(kind)),
    WaitUntil(TheLabelsShown(), equals([groupNamed(kind)])),
  );

// ---------------------------------------------------------------------------------------------
// The groups

/** «گروه‌های پیگیری به صورت زیر باشد» — exactly these, in order. */
export const EnsureTheGroupsAre = (expected: readonly Row[]): Task =>
  Task.where(
    d`#actor ensures ${expected.length} groups of follow-ups are shown`,
    WaitUntil(
      Question.about('the groups of follow-ups', async (actor) =>
        (await actor.answer(TheGroupsShown())).map((group) => ({
          [GROUP]: read(group.label),
          [COUNT]: String(group.count),
          [AMOUNT]: group.amount,
        })),
      ),
      equals(onTheColumns(expected, [GROUP, COUNT, AMOUNT])),
    ),
  );

export const EnsureTheGroupIsShown = (label: string): Task =>
  Task.where(
    d`#actor ensures the group «${label}» is shown`,
    Ensure.that(
      Question.about('how many such groups there are', async (actor) =>
        (await actor.answer(TheLabelsShown())).filter(
          (shown) => shown === groupNamed(label),
        ),
      ),
      equals([groupNamed(label)]),
    ),
  );

export const EnsureTheGroupIsNotShown = (label: string): Task =>
  Task.where(
    d`#actor ensures the group «${label}» is not shown`,
    Ensure.that(ThePageHasLoaded(), isTrue()),
    Ensure.that(
      Question.about('such groups', async (actor) =>
        (await actor.answer(TheLabelsShown())).filter(
          (shown) => shown === groupNamed(label),
        ),
      ),
      equals<string[]>([]),
    ),
  );

const OpenTheGroup = (label: string): Task => {
  const isOpen = () =>
    Attribute.called('aria-expanded').of(FollowUpsPage.groupTitle(label));
  return Task.where(
    d`#actor opens the group «${label}»`,
    WaitUntil(FollowUpsPage.groupTitle(label), isPresent()),
    Check.whether(isOpen(), not(equals('true'))).andIfSo(
      Click.on(FollowUpsPage.groupTitle(label)),
    ),
    WaitUntil(isOpen(), equals('true')),
    WaitUntil(FollowUpsPage.groupContent(label), isPresent()),
  );
};

/** «راهنمای گروه "…" "…" باشد» — the line saying how its items are closed. */
export const EnsureTheGroupSaysHowItIsClosed = (
  label: string,
  line: string,
): Task =>
  Task.where(
    d`#actor ensures the group «${label}» says «${line}»`,
    OpenTheGroup(groupNamed(label)),
    Ensure.that(
      Text.of(FollowUpsPage.groupContent(groupNamed(label))).as(read),
      includes(read(line)),
    ),
  );

// ---------------------------------------------------------------------------------------------
// The items

interface ReadItemsNotes {
  itemsRead: Row[];
}

/** A group's rows; its title's count is also what tells a table with a further page. */
const TheRowsOfTheGroup = (label: string, columns: readonly string[]) =>
  Question.about(d`the items of «${label}»`, async (actor) =>
    (
      await actor.answer(
        RowsAtOnce(
          FollowUpsPage.everyHeaderOf(label),
          FollowUpsPage.everyCellOf(label),
          columns,
        ),
      )
    ).map((row): Row => ({ ...row, [GROUP]: read(label) })),
  );

const ReadTheGroup = (
  { label, count }: GroupShown,
  columns: readonly string[],
): Task =>
  Task.where(
    d`#actor reads the group «${label}»`,
    OpenTheGroup(label),
    WaitUntil(
      Question.about(
        d`how many items «${label}» lists`,
        async (actor) =>
          (await actor.answer(TheRowsOfTheGroup(label, columns))).length,
      ),
      equals(count),
    ),
    Interaction.where(
      d`#actor notes the items of «${label}»`,
      async (actor) => {
        const itemsRead = [
          ...(await actor.answer(notes<ReadItemsNotes>().get('itemsRead'))),
          ...(await actor.answer(TheRowsOfTheGroup(label, columns))),
        ];
        await notes<ReadItemsNotes>()
          .set('itemsRead', itemsRead)
          .performAs(actor);
      },
    ),
  );

/** Every group shown, or those `among` them, opened and read one after the other. */
const ReadTheGroups = (
  columns: readonly string[],
  among: (label: string) => boolean = () => true,
): Task =>
  taskDependingOn(
    '#actor reads the items of the follow-ups',
    TheGroupsShown(),
    (groups) => [
      notes<ReadItemsNotes>().set('itemsRead', []),
      ...groups
        .filter(({ label }) => among(label))
        .map((group) => ReadTheGroup(group, columns)),
    ],
  );

const TheItemsRead = (columns: readonly string[]): QuestionAdapter<Row[]> =>
  Question.about('the items read', async (actor) =>
    onTheColumns(
      await actor.answer(notes<ReadItemsNotes>().get('itemsRead')),
      columns,
    ),
  );

const besidesTheGroup = (columns: readonly string[]): string[] =>
  columns.filter((column) => column !== GROUP);

/** «موارد پیگیری به صورت زیر باشد» — exactly these, in the page's order. */
export const EnsureTheItemsAre = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures there are ${expected.length} follow-ups`,
    ReadTheGroups(besidesTheGroup(columns)),
    Ensure.that(TheItemsRead(columns), equals(onTheColumns(expected, columns))),
  );
};

/** «موارد پیگیری شامل ردیف(‌های) زیر باشد» — each of these once, among others. */
export const EnsureTheItemsInclude = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  const wanted = onTheColumns(expected, columns);
  const labels = expected.map((row) => groupNamed(row[GROUP]));
  return Task.where(
    d`#actor ensures ${expected.length} items are among the follow-ups`,
    ReadTheGroups(besidesTheGroup(columns), (label) => labels.includes(label)),
    // What was read comes along when none matches, so a failure shows the difference.
    Ensure.that(
      Question.about('the items looked for', async (actor) => {
        const items = await actor.answer(TheItemsRead(columns));
        const found = items.filter((item) =>
          wanted.some((one) =>
            columns.every((column) => one[column] === item[column]),
          ),
        );
        return found.length === 0 ? items : found;
      }),
      equals(wanted),
    ),
  );
};

/** «پیش‌فاکتور "…" در پیگیری‌ها نباشد» — named by no item of any group. */
export const EnsureNoItemIsAbout = (proformaNumber: string): Task =>
  Task.where(
    d`#actor ensures nothing is to follow up about ${proformaNumber}`,
    ReadTheGroups([DESCRIPTION]),
    Ensure.that(TheItemsRead([DESCRIPTION]), not(equals<Row[]>([]))),
    Ensure.that(
      Question.about(d`the items about ${proformaNumber}`, async (actor) =>
        theColumn(
          await actor.answer(TheItemsRead([DESCRIPTION])),
          DESCRIPTION,
        ).filter((description) => description.includes(read(proformaNumber))),
      ),
      equals<string[]>([]),
    ),
  );

// ---------------------------------------------------------------------------------------------
// «تلاش …»

export const attemptToViewTheFollowUps = (actor: Actor): Promise<void> =>
  attemptToView(actor, 'finance/follow-ups');
