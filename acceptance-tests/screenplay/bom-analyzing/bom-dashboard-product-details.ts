import {
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { contain, Ensure, equals, not } from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { Clear, Click, Enter, isVisible, Scroll, Text } from '@serenity-js/web';
import { BomDashboardPage } from '../ui/bom-dashboard-page';
import {
  ApprovalFilter,
  NumberSearch,
  ViewBomDashboard,
} from './bom-dashboard-list';
import { fromRenderedNumber } from '../common/persian-digits';
import { differenceShownIn } from '../common/weight-difference';
import { parseJalaliDateTime } from '../common/jalali-datetime';
import {
  RegisteredProduct,
  theProductRegisteredWithName,
} from '../bom-registration/product-details';
import { theDashboardProductNameOf } from './bom-dashboard-fixtures';
import { ROUTINE_EDIT_REASON } from '../common/edit-reason';
import { readAsTheSystemAdmin } from '../common/observer';
import { taskDependingOn } from '../common/task-depending-on';
import { withLatinDigits } from '../common/persian-digits';

/**
 * The per-product half of `bom-dashboard.feature` — covers the "انتخاب یک محصول از داشبورد"
 * rule and the rules layered on top of it (per-line weight, standard weight, weight difference and
 * description visibility, approval
 * status/reviewer visibility, the panel half of the dashboard-wide approval filter, the inline
 * weight edit, the description
 * edit dialog, per-analysis
 * score visibility, score-desc ordering). Approving and rejecting from the dashboard live with the
 * rest of the review vocabulary, in `daily-bom-approval.ts`.
 *
 * Mirrors the split `screenplay/bom-reporting/` makes between its `bom-report-list.ts`
 * (page-locating tasks) and `bom-report-details.ts` (per-detail-dialog tasks): this module never
 * navigates to the dashboard on its own — it always starts from one of `ViewBomDashboard`'s
 * variants, the same way `bom-report-details.ts#OpenBomReportDetails` starts from
 * `ViewBomReportList.unfiltered()`.
 *
 * Every quantity the panel renders (the weights) goes through the frontend's
 * Persian-number pipe, so the questions here hand back `fromRenderedNumber` of it — plain Latin
 * notation, sign included — and the step definitions compare against the Gherkin literal as written.
 *
 * **The score is answered through the API, not the page.** The dashboard stopped displaying a
 * per-analysis score (GitHub issue #38) — the panels are still rendered score-desc, but no «امتیاز»
 * appears anywhere on screen. The score rule is a backend calculation with no screen as its point,
 * so its `Then`s take the API door (`POST boms/dashboard/:productId/daily-boms`, which still returns
 * `score` per item, score-desc) — the "a backend rule stays on the API door even when phrased
 * actively" case in `acceptance-tests/CLAUDE.md`'s "Which door a step goes through". The `When`
 * before them still opens the dashboard in the browser; only the reading of the score moved.
 *
 * The "the per-product panel I just selected" problem is resolved by taking `productName`
 * explicitly: every `Ensure*` task is bound to a specific product, and every `Open*` task that
 * selects a product passes the same product name to the follow-up assertion. The step
 * definitions (`bom-dashboard.steps.ts`) thread that product name through, the same way
 * `bom-report-details.ts#OpenBomReportDetails` does.
 */

/** One line of a daily BOM as the dashboard shows it, every quantity in plain Latin notation
 * (`fromRenderedNumber`) and the line keyed to the order number of the card it sits in. A zero
 * difference reads "0" here although the page leaves its cell blank (`differenceShownIn`). The
 * description is the card's, not the line's — the page shows it once per daily BOM, in the card's
 * header table — so every line of one card carries the same one. */
export interface DailyBomLine {
  orderNumber: string;
  componentName: string;
  materialName: string;
  standardWeight: string;
  actualWeight: string;
  difference: string;
  description: string;
}

/** The lines table's column headers, as the page names them — see
 * `BomDashboardPage.cardLineHeaderCells`. The description is not among them: it lives in the
 * card's header table (`BomDashboardPage.cardDescriptionCell`). */
const LINE_COLUMNS = {
  componentName: 'نام جز',
  materialName: 'نام مواد اولیه',
  standardWeight: 'وزن استاندارد',
  actualWeight: 'وزن ثبت‌شده',
  difference: 'اختلاف وزن',
} as const;

/** The feature's "بازه زمانی امروز" — the background comment fixes the test clock on 1403/06/15.
 * Entered into «بازه زمانی»'s free range as written (`OpenProductDailyBomList`), and parsed
 * with `parseJalaliDateTime` for the API door — the same interpretation the fixtures froze the
 * clock with when they registered each daily BOM, so the API range selects exactly the rows the UI's
 * does. */
const TODAY = { from: '1403/06/15 00:00', to: '1403/06/16 00:00' } as const;

/** One daily BOM as `POST boms/dashboard/:productId/daily-boms` answers it — only the fields the
 * score rules read. */
interface ProductDailyBomItem {
  orderNumber: string;
  /** `null` for a daily BOM pinned to no standard BOM (MI, plan `2026-12-07-…`). */
  score: number | null;
}

/** A daily BOM's order number and score, as the score-ordering rule's table lists them. */
export interface RankedDailyBom {
  orderNumber: string;
  /** `null` — «بدون آنالیز استاندارد» — for a daily BOM with no standard BOM. */
  score: number | null;
}

/** Asks the backend for a product's daily BOMs — optionally within a Jalali range — the API door
 * of the score rules. The answer is read back with `DailyBomsOfTheLastResponse`. */
const RequestTheDailyBomsOf = (
  product: RegisteredProduct,
  range?: { from: string; to: string },
): Task =>
  Task.where(
    d`#actor requests the daily BOMs of ${product.name} from the dashboard API`,
    Send.a(
      PostRequest.to(`boms/dashboard/${product.id}/daily-boms`).with(
        range
          ? {
              from: parseJalaliDateTime(range.from).toISOString(),
              to: parseJalaliDateTime(range.to).toISOString(),
            }
          : {},
      ),
    ),
    Ensure.that(LastResponse.status(), equals(200)),
  );

/** The daily BOMs of the last `RequestTheDailyBomsOf`, in the order the backend answered — which
 * is score-desc by contract. */
const DailyBomsOfTheLastResponse = (): QuestionAdapter<RankedDailyBom[]> =>
  Question.about(
    'the order numbers and scores of the daily BOMs the dashboard API answered with',
    async (actor) =>
      (
        await actor.answer(
          LastResponse.body<{ items: ProductDailyBomItem[] }>(),
        )
      ).items.map(({ orderNumber, score }) => ({ orderNumber, score })),
  );

/** Order-number cells from the per-product panel, in rendered (top-to-bottom, score-desc)
 * order. */
const OrderNumberCellsInPanel = (
  productName: string,
): QuestionAdapter<string[]> =>
  Question.about(
    `the order number cells in ${productName}'s panel, in rendered order`,
    async (actor) =>
      (
        await actor.answer(
          Text.ofAll(BomDashboardPage.orderNumberCellsInPanel(productName)),
        )
      ).map((cell) => cell.trim()),
  );

/** Same cells, sorted — for the set-membership claim "با شماره سفارش «...»". */
const SortedOrderNumberCellsInPanel = (
  productName: string,
): QuestionAdapter<string[]> =>
  Question.about(
    `the order number cells in ${productName}'s panel, sorted`,
    async (actor) => {
      const values = await actor.answer(OrderNumberCellsInPanel(productName));
      return [...values].sort();
    },
  );

/**
 * Every line of every daily-BOM card in the per-product panel, card by card in rendered order.
 * Each line is read by column header rather than position — the value under «اختلاف وزن» is
 * whatever the page puts under the header it calls that — and carries the order number and
 * description of its own card, read from that card's header table, so a line can never be
 * credited to the wrong analysis. A header the page does
 * not render fails loudly with the headers it does render.
 */
const DailyBomLinesInPanel = (
  productName: string,
): QuestionAdapter<DailyBomLine[]> =>
  Question.about(
    `the daily-BOM lines in ${productName}'s panel, in rendered order`,
    async (actor) => {
      const cards = await actor.answer(
        BomDashboardPage.dailyBomCardsInPanel(productName),
      );
      const lines: DailyBomLine[] = [];
      for (const card of cards) {
        const orderNumber = (
          await actor.answer(
            Text.of(BomDashboardPage.cardOrderNumberCell().of(card)),
          )
        ).trim();
        const description = (
          await actor.answer(
            Text.of(BomDashboardPage.cardDescriptionCell().of(card)),
          )
        ).trim();
        const headers = (
          await actor.answer(
            Text.ofAll(BomDashboardPage.cardLineHeaderCells().of(card)),
          )
        ).map((header) => header.trim());
        const columnIndex = (header: string): number => {
          const index = headers.indexOf(header);
          if (index === -1) {
            throw new Error(
              `The lines table of daily BOM "${orderNumber}" has no "${header}" column ` +
                `(it has: ${headers.join(' | ')}).`,
            );
          }
          return index;
        };
        const rows = await actor.answer(
          BomDashboardPage.cardLineRows().of(card),
        );
        for (const row of rows) {
          const cells = (
            await actor.answer(
              Text.ofAll(BomDashboardPage.lineRowCells().of(row)),
            )
          ).map((cell) => cell.trim());
          const cell = (header: string): string =>
            cells[columnIndex(header)] ?? '';
          lines.push({
            orderNumber,
            componentName: cell(LINE_COLUMNS.componentName),
            materialName: cell(LINE_COLUMNS.materialName),
            standardWeight: fromRenderedNumber(
              cell(LINE_COLUMNS.standardWeight),
            ),
            actualWeight: fromRenderedNumber(cell(LINE_COLUMNS.actualWeight)),
            difference: differenceShownIn(cell(LINE_COLUMNS.difference)),
            description,
          });
        }
      }
      return lines;
    },
  );

/** "نیکروش محصول ... را از داشبورد با بازه زمانی امروز انتخاب می کند" — the per-product selection
 * step from three of the feature's rules — and, given a `range` and `approvalFilters`, the
 * approval-filter rule's "... با تاریخ و زمان ثبت بین ... و ... و انتخاب مقادیر ... برای فیلتر ...
 * انتخاب می کند": the filters are set on the dashboard before the product is clicked, so the panel
 * opens already filtered. Combines the dashboard's "today" range filter with the
 * click on the product's select button and waits for the per-product panel to render, since the
 * dispatch's API surface loads each product's daily-BOM list lazily on selection.
 *
 * The "with بازه زمانی امروز" wording is the feature's own shorthand for the
 * "1403/06/15 00:00" to "1403/06/16 00:00" range (the dashboard's own background comment confirms
 * the test clock is frozen to `1403/06/15`), so the literal from/to are passed straight through
 * «بازه زمانی»'s free range — exactly the way
 * `ViewBomDashboard.filteredByDateRangeBetween` does, no `parseJalaliDateTime` here either.
 *
 * The wait is on the panel's **heading**, not the whole panel, and `Scroll.to` brings that heading
 * into view first. Both are load-bearing. `isVisible()` hit-tests the element's centre with
 * `elementFromPoint`, so it passes only for an element whose centre is on screen and uncovered.
 * With the background's real daily-BOM volume the panel renders taller than the default
 * Playwright viewport (1280×720): unscrolled, its centre lies below the fold, and the wait times
 * out however long the budget. Scrolling to the whole panel was not enough either (issue #173):
 * on wide screens the app bar is sticky (56 px) and `html` has a matching `scroll-padding`, so a
 * scrolled-to panel's top lands at ≈80 px (56 + the panel's own 24 px `scroll-margin`). A panel of
 * four cards (≈1250 px, the no-standard-BOM ORD-7003 scenario) then has its centre at ≈705 px,
 * right on the fixed «بازگشت به بالا» bar along the bottom (656–720 px), which `elementFromPoint`
 * finds instead. The heading is one line at the top of the panel, so once it is scrolled to its
 * centre is clear of both bars whatever the panel's height. */
export const OpenProductDailyBomList = (
  productName: string,
  {
    range = TODAY,
    approvalFilters = [],
    numberSearches = [],
  }: {
    range?: { from: string; to: string };
    approvalFilters?: ApprovalFilter[];
    numberSearches?: NumberSearch[];
  } = {},
): Task =>
  Task.where(
    d`#actor opens the daily BOM list for "${productName}" from the dashboard`,
    RememberTheProductInFocus(productName),
    numberSearches.length > 0
      ? ViewBomDashboard.filteredByDateRangeAndNumbersBetween(
          range.from,
          range.to,
          numberSearches,
        )
      : approvalFilters.length > 0
        ? ViewBomDashboard.filteredByDateRangeAndApprovalBetween(
            range.from,
            range.to,
            approvalFilters,
          )
        : ViewBomDashboard.filteredByDateRangeBetween(range.from, range.to),
    Click.on(BomDashboardPage.productSelectButton(productName)),
    Scroll.to(BomDashboardPage.productPanelHeading(productName)),
    WaitUntil(BomDashboardPage.productPanelHeading(productName), isVisible()),
  );

/** "نیکروش آن آنالیز روزانه را در داشبورد مشاهده می کند" — the score-visibility rule's own
 * "انتخاب" step, which doesn't name a product in the Gherkin (the rule's own `Given` registers
 * both product and BOM itself), so this overload takes the product name as a parameter from the
 * caller rather than the feature's own named product. Same `Scroll.to` and heading-wait reasoning
 * as `OpenProductDailyBomList` above — the panel can render below the fold, and its centre under
 * the «بازگشت به بالا» bar. */
export const OpenThatDailyBomListInTheDashboard = (productName: string): Task =>
  Task.where(
    d`#actor opens that daily BOM's product list in the dashboard`,
    ViewBomDashboard.unfiltered(),
    Click.on(BomDashboardPage.productSelectButton(productName)),
    Scroll.to(BomDashboardPage.productPanelHeading(productName)),
    WaitUntil(BomDashboardPage.productPanelHeading(productName), isVisible()),
  );

/** "انتظار می رود آنالیز های روزانه با شماره سفارش «...» برای آن محصول نمایش داده شود", and the
 * approval filter's "فقط آنالیز های روزانه با شماره سفارش «...» نمایش داده شود" — a set-membership
 * claim; `EnsureDailyBomsRankedByScore` is what tests the score-desc order. */
export const EnsureDailyBomsWithOrderNumbersShown = (
  productName: string,
  orderNumbers: string[],
): Task =>
  Task.where(
    d`#actor ensures the daily BOMs in ${productName}'s panel are exactly: ${orderNumbers.join('، ')}`,
    Ensure.that(
      SortedOrderNumberCellsInPanel(productName),
      equals([...orderNumbers].sort()),
    ),
  );

/** "انتظار می رود آنالیز های روزانه به ترتیب زیر بر اساس امتیاز نمایش داده شود" — two facts,
 * each read through the door that can still show it. The page no longer displays a score, but it
 * still renders the panels score-desc, so the order of the order numbers on screen is asserted
 * there; the scores that justify that order, and the backend's own score-desc ranking, are asserted
 * through the API for the same "today" range the panel was opened with.
 *
 * The table's daily BOMs, in the table's order, with the table's scores — any other daily BOM of
 * the product left aside wherever it ranks. Issue #126's «اصلاح یک آنالیز استاندارد اختلاف آنالیز
 * های روزانه آنالیز استاندارد دیگر …» ranks its two new daily BOMs while the background's two stay
 * in the same panel; the earlier ordering examples list every daily BOM of the panel anyway, and
 * each listed one must still be there. */
export const EnsureDailyBomsRankedByScore = (
  product: RegisteredProduct,
  expected: RankedDailyBom[],
): Task => {
  const listed = new Set(expected.map(({ orderNumber }) => orderNumber));
  return Task.where(
    d`#actor ensures the daily BOMs of ${product.name} are ranked by score as expected`,
    Ensure.that(
      Question.about(
        `the listed order numbers in ${product.name}'s panel, in rendered order`,
        async (actor) =>
          (await actor.answer(OrderNumberCellsInPanel(product.name))).filter(
            (orderNumber) => listed.has(orderNumber),
          ),
      ),
      equals(expected.map(({ orderNumber }) => orderNumber)),
    ),
    RequestTheDailyBomsOf(product, TODAY),
    Ensure.that(
      Question.about(
        `the listed daily BOMs the dashboard API answered with, in its order`,
        async (actor) =>
          (await actor.answer(DailyBomsOfTheLastResponse())).filter(
            ({ orderNumber }) => listed.has(orderNumber),
          ),
      ),
      equals(expected),
    ),
  );
};

const lineSortKey = (line: DailyBomLine): string =>
  [line.orderNumber, line.componentName, line.materialName].join('\u0000');

const sortLines = (lines: DailyBomLine[]): DailyBomLine[] =>
  [...lines].sort((a, b) => lineSortKey(a).localeCompare(lineSortKey(b)));

/** "انتظار می رود لیست شامل موارد زیر باشد" — every line of the panel, exactly. Both sides are
 * sorted by (order number, component, material) first: the rule is about what each line shows
 * (weights, difference, description), not the order lines interleave in — that order is the score rule's
 * business. */
export const EnsureDailyBomLinesAreExactly = (
  productName: string,
  expected: DailyBomLine[],
): Task =>
  Task.where(
    d`#actor ensures the per-line rows in ${productName}'s panel are exactly as expected`,
    Ensure.that(
      Question.about(
        `the daily-BOM lines in ${productName}'s panel, sorted by order number/component/material`,
        async (actor) =>
          sortLines(await actor.answer(DailyBomLinesInPanel(productName))),
      ),
      equals(sortLines(expected)),
    ),
  );

/** "انتظار می رود اختلاف وزن مواد اولیه «...» جز «...» برابر «...» نمایش داده شود" — the one line
 * of that component and material in the product's panel, read the same way as the list's
 * «اختلاف وزن» column (`differenceShownIn`). Asserting the list of matching lines rather than its
 * first item also catches a missing line or a stray second one. */
export const EnsureWeightDifferenceIs = (
  productName: string,
  componentName: string,
  materialName: string,
  difference: string,
): Task =>
  Task.where(
    d`#actor ensures the weight difference of "${materialName}" in "${componentName}" in ${productName}'s panel is "${difference}"`,
    Ensure.that(
      Question.about(
        `the weight difference of "${materialName}" in "${componentName}" in ${productName}'s panel`,
        async (actor) =>
          (await actor.answer(DailyBomLinesInPanel(productName)))
            .filter(
              (line) =>
                line.componentName === componentName &&
                line.materialName === materialName,
            )
            .map((line) => line.difference),
      ),
      equals([difference]),
    ),
  );

/** "انتظار می رود امتیاز آن آنالیز روزانه برابر «...» نمایش داده شود" — answered through the API
 * (see the module comment: the page shows no score any more). The rule's `Given` registers exactly
 * one daily BOM for a fresh product, so the product's whole list is that one score; asserting the
 * list rather than its first item also catches a stray second analysis. */
export const EnsureDailyBomScoreIs = (
  product: RegisteredProduct,
  score: number,
): Task =>
  Task.where(
    d`#actor ensures the score of the daily BOM of ${product.name} is ${score}`,
    RequestTheDailyBomsOf(product),
    Ensure.that(
      Question.about(
        `the scores of ${product.name}'s daily BOMs`,
        async (actor) =>
          (await actor.answer(DailyBomsOfTheLastResponse())).map(
            ({ score: each }) => each,
          ),
      ),
      equals([score]),
    ),
  );

/**
 * The product whose panel the scenario last opened — the panel the shared order-number and approval
 * `Then`s read (`step-definitions/common.steps.ts`).
 * Set as `OpenProductDailyBomList` runs, so it always names the panel actually on screen.
 */
let productInFocus: string | undefined;

const RememberTheProductInFocus = (productName: string): Interaction =>
  Interaction.where(d`#actor keeps ${productName} in focus`, () => {
    productInFocus = productName;
  });

export const theProductInFocusOnTheDashboard = (): string => {
  if (!productInFocus) {
    throw new Error(
      'No product panel has been opened on the dashboard yet — expected a preceding "محصول ... ' +
        'را از داشبورد ... انتخاب" step.',
    );
  }
  return productInFocus;
};

/**
 * The daily BOM a dashboard step last acted on — "آن آنالیز روزانه" in the «از داشبورد» `Then`s.
 * Its product follows from the background (`theDashboardProductNameOf`).
 */
let dashboardDailyBomInFocus: string | undefined;

const rememberTheDashboardDailyBomInFocus = (
  orderNumber: string,
): Interaction =>
  Interaction.where(d`#actor keeps daily BOM "${orderNumber}" in focus`, () => {
    dashboardDailyBomInFocus = orderNumber;
  });

const theDashboardDailyBomInFocus = (): string => {
  if (!dashboardDailyBomInFocus) {
    throw new Error(
      'No daily BOM has been acted on from the dashboard yet — expected a preceding «از داشبورد» ' +
        'step.',
    );
  }
  return dashboardDailyBomInFocus;
};

/** One daily BOM's review as a dashboard card or a report row shows it: «در انتظار تایید» /
 * «تایید» / «عدم تایید», and the reviewer's name or «-». */
export interface ShownApproval {
  orderNumber: string;
  approvalStatus: string;
  reviewedBy: string;
}

const byOrderNumber = (
  a: { orderNumber: string },
  b: { orderNumber: string },
): number => a.orderNumber.localeCompare(b.orderNumber);

/** Every card's approval in a product's panel. */
const DailyBomApprovalsInPanel = (
  productName: string,
): QuestionAdapter<ShownApproval[]> =>
  Question.about(
    `the approval of every daily BOM in ${productName}'s panel`,
    async (actor) => {
      const cards = await actor.answer(
        BomDashboardPage.dailyBomCardsInPanel(productName),
      );
      const approvals: ShownApproval[] = [];
      for (const card of cards) {
        const read = async (
          cell: ReturnType<typeof BomDashboardPage.cardOrderNumberCell>,
        ) => (await actor.answer(Text.of(cell.of(card)))).trim();
        approvals.push({
          orderNumber: await read(BomDashboardPage.cardOrderNumberCell()),
          approvalStatus: await read(BomDashboardPage.cardApprovalStatusCell()),
          reviewedBy: await read(BomDashboardPage.cardReviewerCell()),
        });
      }
      return approvals.sort(byOrderNumber);
    },
  );

/** "انتظار می رود وضعیت تایید آنالیز های روزانه به صورت زیر نمایش داده شود" (dashboard branch) —
 * order-independent: the rule is about what each card says, the order is the score rule's. */
export const EnsureDailyBomApprovalsShownInPanel = (
  productName: string,
  expected: ShownApproval[],
): Task =>
  Task.where(
    d`#actor ensures the approvals shown in ${productName}'s panel are as expected`,
    Ensure.that(
      DailyBomApprovalsInPanel(productName),
      equals([...expected].sort(byOrderNumber)),
    ),
  );

/** A daily BOM's order number and the tracking number shown beside it. */
export interface ShownTrackingNumber {
  orderNumber: string;
  trackingNumber: string;
}

/** Every card's order number and tracking number in a product's panel, sorted by order number —
 * the rule is about what each card shows, the order is the score rule's. */
const DailyBomTrackingNumbersInPanel = (
  productName: string,
): QuestionAdapter<ShownTrackingNumber[]> =>
  Question.about(
    `the tracking number of every daily BOM in ${productName}'s panel`,
    async (actor) => {
      const cards = await actor.answer(
        BomDashboardPage.dailyBomCardsInPanel(productName),
      );
      const shown: ShownTrackingNumber[] = [];
      for (const card of cards) {
        const read = async (
          cell: ReturnType<typeof BomDashboardPage.cardOrderNumberCell>,
        ) => (await actor.answer(Text.of(cell.of(card)))).trim();
        shown.push({
          orderNumber: await read(BomDashboardPage.cardOrderNumberCell()),
          trackingNumber: await read(BomDashboardPage.cardTrackingNumberCell()),
        });
      }
      return shown.sort(byOrderNumber);
    },
  );

/** "انتظار می رود شماره ردیابی آنالیز های روزانه به صورت زیر نمایش داده شود" — every card in the
 * product's panel, order number → tracking number. */
export const EnsureDailyBomTrackingNumbersShownInPanel = (
  productName: string,
  expected: ShownTrackingNumber[],
): Task =>
  Task.where(
    d`#actor ensures the tracking numbers shown in ${productName}'s panel are as expected`,
    Ensure.that(
      DailyBomTrackingNumbersInPanel(productName),
      equals([...expected].sort(byOrderNumber)),
    ),
  );

/**
 * "انتظار می رود آن آنالیز روزانه دیگر در داشبورد نمایش داده نشود" — the card of the daily BOM last
 * acted on from the dashboard has left its product's panel (or the panel itself has closed, the
 * product having nothing left that matches the filters). `Ensure.eventually`: the page re-reads the
 * list once the approval has been answered, so the card can linger for a moment; one that never
 * leaves still fails, on timeout. Not vacuous: the «از داشبورد» step that put the daily BOM in focus
 * waited for its card to be on screen first.
 */
export const EnsureTheDashboardNoLongerShowsThatDailyBom = (): Task => {
  const orderNumber = theDashboardDailyBomInFocus();
  return Task.where(
    d`#actor ensures the dashboard no longer shows daily BOM "${orderNumber}"`,
    Ensure.eventually(
      OrderNumberCellsInPanel(theDashboardProductNameOf(orderNumber)),
      not(contain(orderNumber)),
    ),
  );
};

/**
 * Opens the product panel a dashboard daily BOM sits in, today's range, and waits for its card —
 * the first half of every «از داشبورد» action on one daily BOM (edit a weight, edit the
 * description, approve, reject), which also makes it "آن آنالیز روزانه" for the `Then`s after.
 * The product is the one the dashboard background registered that order number under.
 *
 * The panel opens under the dashboard's default filters — «در انتظار تایید» only — unless
 * `approvalFilters` says otherwise: an approved or rejected daily BOM is reachable only by changing
 * the «وضعیت تایید» filter first.
 */
export const LocateTheDailyBomCardInTheDashboard = (
  orderNumber: string,
  approvalFilters: ApprovalFilter[] = [],
): Task => {
  const card = theDashboardCardOf(orderNumber);
  return Task.where(
    d`#actor locates daily BOM "${orderNumber}" on the dashboard`,
    OpenProductDailyBomList(theDashboardProductNameOf(orderNumber), {
      approvalFilters,
    }),
    Scroll.to(card),
    WaitUntil(card, isVisible()),
    rememberTheDashboardDailyBomInFocus(orderNumber),
  );
};

/** The card of the daily BOM `orderNumber`, in the panel of the product it was registered under. */
const theDashboardCardOf = (orderNumber: string) =>
  BomDashboardPage.dailyBomCard(
    theDashboardProductNameOf(orderNumber),
    orderNumber,
  );

/**
 * Opens the dashboard with no date range — the page's own default — and the panel of `productName`,
 * and waits for the card of daily BOM `orderNumber`: the dashboard's way to a daily BOM that no
 * dashboard background registered (daily-bom-edit-details.feature's, registered at the scenario's
 * start, after which the clock is moved *back*, so no "today" range would hold it). The default
 * «در انتظار تایید» filter applies, so the daily BOM must be pending.
 */
export const LocateTheDailyBomCardUnderProduct = (
  productName: string,
  orderNumber: string,
): Task => {
  const card = BomDashboardPage.dailyBomCard(productName, orderNumber);
  return Task.where(
    d`#actor locates daily BOM "${orderNumber}" of "${productName}" on the dashboard`,
    OpenThatDailyBomListInTheDashboard(productName),
    Scroll.to(card),
    WaitUntil(card, isVisible()),
  );
};

/**
 * Edits one line's weight inline on an already located card and saves it: «ذخیره» asks why, in a
 * small dialog (issue #73), the reason is written and sent with «ثبت», and the task waits for the
 * dialog and then the inline editor to close — the sign the save has been answered.
 */
const EditTheWeightOnTheCard = (
  card: ReturnType<typeof BomDashboardPage.dailyBomCard>,
  componentName: string,
  materialName: string,
  weight: string,
  reason: string,
): Task => {
  const weightInput = BomDashboardPage.cardWeightInput(
    componentName,
    materialName,
  ).of(card);
  const reasonField = BomDashboardPage.editReasonDialogField();
  return Task.where(
    d`#actor edits the weight of "${materialName}" in "${componentName}" to ${weight} on the card because "${reason}"`,
    Click.on(
      BomDashboardPage.cardEditWeightButton(componentName, materialName).of(
        card,
      ),
    ),
    WaitUntil(weightInput, isVisible()),
    Enter.theValue(weight).into(weightInput),
    Click.on(BomDashboardPage.cardSaveWeightButton().of(card)),
    WaitUntil(reasonField, isVisible()),
    Enter.theValue(reason).into(reasonField),
    Click.on(BomDashboardPage.editReasonDialogSubmitButton()),
    WaitUntil(BomDashboardPage.editReasonDialog(), isGone()),
    WaitUntil(weightInput, isGone()),
  );
};

/**
 * "وزن مواد اولیه «...» جز «...» در آنالیز روزانه با شماره سفارش «...» را از داشبورد به «...» تغییر
 * می دهد" — opens that daily BOM's card in today's panel and edits the one line's weight inline
 * (`EditTheWeightOnTheCard`). The step names no reason, so a routine one is given.
 */
export const ChangeMaterialWeight = {
  fromTheDashboard: (
    orderNumber: string,
    componentName: string,
    materialName: string,
    weight: string,
    reason: string = ROUTINE_EDIT_REASON,
  ): Task =>
    Task.where(
      d`#actor changes the weight of "${materialName}" in "${componentName}" of daily BOM "${orderNumber}" to ${weight} from the dashboard`,
      LocateTheDailyBomCardInTheDashboard(orderNumber),
      EditTheWeightOnTheCard(
        theDashboardCardOf(orderNumber),
        componentName,
        materialName,
        weight,
        reason,
      ),
    ),

  /** «… آن آنالیز روزانه را از داشبورد با دلیل «…» به «…» تغییر می دهد» — the same edit, on a daily
   * BOM found under `productName` with no date range (`LocateTheDailyBomCardUnderProduct`). */
  fromTheDashboardUnderProduct: (
    productName: string,
    orderNumber: string,
    componentName: string,
    materialName: string,
    weight: string,
    reason: string,
  ): Task =>
    Task.where(
      d`#actor changes the weight of "${materialName}" in "${componentName}" of daily BOM "${orderNumber}" to ${weight} from the dashboard because "${reason}"`,
      LocateTheDailyBomCardUnderProduct(productName, orderNumber),
      EditTheWeightOnTheCard(
        BomDashboardPage.dailyBomCard(productName, orderNumber),
        componentName,
        materialName,
        weight,
        reason,
      ),
    ),
};

/**
 * "توضیحات آنالیز روزانه با شماره سفارش «...» را از داشبورد به «...» تغییر می دهد" — opens that
 * daily BOM's card in today's panel, opens its edit-description dialog, replaces the text and
 * saves, waiting for the dialog to close: the sign the save has been answered, and what makes the
 * cards reachable by role again (the open dialog leaves the page `aria-hidden`). The dialog asks
 * for the edit's reason too (issue #73); the step names none, so a routine one is given.
 */
export const ChangeDailyBomDescription = {
  fromTheDashboard: (
    orderNumber: string,
    description: string,
    reason: string = ROUTINE_EDIT_REASON,
  ): Task => {
    const field = BomDashboardPage.descriptionDialogField();
    return Task.where(
      d`#actor changes the description of daily BOM "${orderNumber}" to "${description}" from the dashboard`,
      LocateTheDailyBomCardInTheDashboard(orderNumber),
      Click.on(
        BomDashboardPage.cardEditDescriptionButton().of(
          theDashboardCardOf(orderNumber),
        ),
      ),
      WaitUntil(field, isVisible()),
      Clear.theValueOf(field),
      Enter.theValue(description).into(field),
      Enter.theValue(reason).into(
        BomDashboardPage.descriptionDialogReasonField(),
      ),
      Click.on(BomDashboardPage.descriptionDialogSaveButton()),
      WaitUntil(BomDashboardPage.descriptionDialog(), isGone()),
    );
  },
};

/**
 * "انتظار می رود توضیحات آن آنالیز روزانه در داشبورد «...» نمایش داده شود" — what the card of the
 * daily BOM last acted on from the dashboard shows as its description. `Ensure.eventually`, not
 * `Ensure.that`: the page re-reads the list only once the dialog has closed, so the card can still
 * show the old text for a moment; a description that never arrives still fails, on timeout.
 */
export const EnsureTheDashboardShowsDescription = (
  description: string,
): Task => {
  const orderNumber = theDashboardDailyBomInFocus();
  return Task.where(
    d`#actor ensures the dashboard shows "${description}" as the description of daily BOM "${orderNumber}"`,
    Ensure.eventually(
      Text.of(
        BomDashboardPage.cardDescriptionCell().of(
          theDashboardCardOf(orderNumber),
        ),
      ).trim(),
      equals(description),
    ),
  );
};

/**
 * "انتظار می رود وضعیت آن آنالیز روزانه در داشبورد «...» و تایید/رد کننده آن «...» نمایش داده شود" —
 * what the card of the daily BOM last acted on from the dashboard says about its review. A reviewed
 * daily BOM has left the default «در انتظار تایید» view, so the dashboard is entered again with the
 * «وضعیت تایید» filter widened to every status — the visitor's own way back to it — and the card's
 * status and reviewer are read there. Every status, rather than just the expected one, so a wrong
 * status reads as exactly that instead of as a missing card.
 */
export const EnsureTheDashboardShowsTheReview = (
  approvalStatus: string,
  reviewedBy: string,
): Task => {
  const orderNumber = theDashboardDailyBomInFocus();
  const card = theDashboardCardOf(orderNumber);
  const read = (cell: ReturnType<typeof BomDashboardPage.cardReviewerCell>) =>
    Text.of(cell.of(card)).trim();
  return Task.where(
    d`#actor ensures the dashboard shows daily BOM "${orderNumber}" as "${approvalStatus}" by "${reviewedBy}"`,
    LocateTheDailyBomCardInTheDashboard(orderNumber, [
      ApprovalFilter.everyStatus(),
    ]),
    Ensure.eventually(
      read(BomDashboardPage.cardApprovalStatusCell()),
      equals(approvalStatus),
    ),
    Ensure.eventually(
      read(BomDashboardPage.cardReviewerCell()),
      equals(reviewedBy),
    ),
  );
};

/** "انتظار می رود امتیاز آن آنالیز روزانه در داشبورد برابر «...» نمایش داده شود" — the daily BOM
 * last acted on from the dashboard. Read through the API for the same reason the other score
 * `Then`s are: the page shows no score (see the module comment). */
export const EnsureTheDashboardScoreIs = (score: number): Task => {
  const orderNumber = theDashboardDailyBomInFocus();
  const product = theProductRegisteredWithName(
    theDashboardProductNameOf(orderNumber),
  );
  return Task.where(
    d`#actor ensures the dashboard scores daily BOM "${orderNumber}" at ${score}`,
    RequestTheDailyBomsOf(product, TODAY),
    Ensure.that(
      Question.about(`the score of daily BOM "${orderNumber}"`, async (actor) =>
        (await actor.answer(DailyBomsOfTheLastResponse()))
          .filter((item) => item.orderNumber === orderNumber)
          .map((item) => item.score),
      ),
      equals([score]),
    ),
  );
};

// ---------------------------------------------------------------------------------------------
// A daily BOM with no standard BOM (plan `2026-12-07-manufacturing-information.md`): listed after
// the scored ones, «بدون آنالیز استاندارد» where its standard weights, differences and score would be.

/** «{actor} آنالیز روزانه «…» را در داشبورد مشاهده می کند» — the panel of its product (read over the
 * API as یاشار, `GET boms/:id`'s `productName`), opened unfiltered; the daily BOM kept in focus. */
export const OpenTheDailyBomInTheDashboard = (orderNumber: string): Task =>
  taskDependingOn(
    d`#actor opens daily BOM "${orderNumber}" in the dashboard`,
    Question.about(d`the product of daily BOM "${orderNumber}"`, async () => {
      const bom = (
        await readAsTheSystemAdmin<Array<{ id: string; orderNumber: string }>>(
          'boms',
        )
      ).find(
        (candidate) =>
          withLatinDigits(candidate.orderNumber) ===
          withLatinDigits(orderNumber),
      );
      if (!bom) {
        throw new Error(`No daily BOM "${orderNumber}" is registered.`);
      }
      return (
        await readAsTheSystemAdmin<{ productName: string }>(`boms/${bom.id}`)
      ).productName;
    }),
    (productName) => [
      RememberTheProductInFocus(productName),
      Interaction.where(
        d`#actor keeps daily BOM "${orderNumber}" in focus`,
        () => {
          dailyBomInFocus = orderNumber;
        },
      ),
      OpenThatDailyBomListInTheDashboard(productName),
    ],
  );

let dailyBomInFocus: string | undefined;

/**
 * «به جای وزن استاندارد، اختلاف وزن و امتیاز آن آنالیز روزانه «…» نمایش داده شود» — that daily BOM's
 * card says the note, and none of its lines shows a standard weight or a difference.
 * ASSUMPTION: the note is somewhere in the card's text, and the two columns are empty, «-» or the note.
 */
export const EnsureThatDailyBomShowsInsteadOfItsComparison = (
  note: string,
): Task =>
  Task.where(
    d`#actor ensures the daily BOM in focus shows "${note}" instead of its comparison`,
    Ensure.that(
      Question.about(
        'what the card of the daily BOM in focus shows of its comparison',
        async (actor) => {
          const productName = theProductInFocusOnTheDashboard();
          const orderNumber = dailyBomInFocus;
          if (!orderNumber) {
            throw new Error('No daily BOM has been opened on the dashboard.');
          }
          let cardText: string | undefined;
          for (const card of await actor.answer(
            BomDashboardPage.dailyBomCardsInPanel(productName),
          )) {
            const shown = (
              await actor.answer(
                Text.of(BomDashboardPage.cardOrderNumberCell().of(card)),
              )
            ).trim();
            if (shown === orderNumber) {
              cardText = (await actor.answer(Text.of(card))).replace(
                /\s+/g,
                ' ',
              );
            }
          }
          const lines = (
            await actor.answer(DailyBomLinesInPanel(productName))
          ).filter((line) => line.orderNumber === orderNumber);
          const shownAsNoComparison = (cell: string) =>
            ['', '-', note].includes(cell.trim());
          return {
            saysTheNote: cardText?.includes(note) ?? false,
            // A blank difference cell reads "0" (`differenceShownIn`) — nothing flagged either way.
            comparisonsShown: lines.filter(
              (line) =>
                !shownAsNoComparison(line.standardWeight) ||
                !(
                  shownAsNoComparison(line.difference) ||
                  line.difference.trim() === '0'
                ),
            ).length,
          };
        },
      ),
      equals({ saysTheNote: true, comparisonsShown: 0 }),
    ),
  );
