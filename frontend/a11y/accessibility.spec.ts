import AxeBuilder from '@axe-core/playwright';
import { expect, Locator, Page, Route, test } from '@playwright/test';
import { QRCodeDecoderErrorCorrectionLevel, QRCodeEncoder } from '@zxing/library';
import type { Result } from 'axe-core';

import {
  ACCESS_TOKEN_RECEIVED_AT_STORAGE_KEY,
  ACCESS_TOKEN_STORAGE_KEY,
} from '../src/app/core/identity/access-token-storage-key';
import { fakeAccessToken } from '../src/app/core/identity/testing/fake-access-token';
import { equipmentQrPayload } from '../src/app/core/qc/equipment-qr';

/**
 * Every route the audit visits, split by whether reaching it needs a session.
 *
 * **Add a path to one of these lists whenever you add a route** — a page missing from them is a page
 * nothing checks. This is the one manual step the gate depends on.
 *
 * `/login` is the only public route: it is the page you see before you have a session, and every
 * other URL sends a visitor without one there. That includes `/no-such-page` — the wildcard route
 * renders the not-found page only for a live session, so an outsider cannot probe which pages exist —
 * which is why it is audited with a session below, as is `/`, the home page.
 *
 * The seeded session is a System Admin (see the `/api/users/me` stub), which is deliberate: that is
 * the role the navigation drawer renders every category for, so the audit grades the fullest tree
 * rather than a trimmed one. Visiting a page opens the categories that hold it, so between them the
 * routes below grade every branch of the drawer expanded.
 *
 * On `/` that role's home shortcuts render five groups (issue #79; «فروش» with finance on) — the section,
 * heading and link markup every role's home shares.
 */
const publicRoutes = ['/login'];
const authenticatedRoutes: string[] = [
  '/no-such-page',
  '/',
  '/users',
  '/orders',
  '/materials',
  '/components',
  '/manufacturing-instructions',
  '/products',
  // A product's page (issue #151): one not classified yet, and one filed two folders deep.
  '/products/1',
  '/products/2',
  // Product classification (issue #149): a family whose allowed values are complete, one branch
  // having its own list, and one that still lacks values.
  '/product-classification',
  '/product-classification/families/fam-1',
  '/product-classification/families/fam-2',
  '/standard-boms',
  '/boms',
  '/boms/dashboard',
  '/audit-log',
  // Shift programs: one in each status, and a week with a corrected day, a gap, the running shift
  // and a date cut in two.
  '/shift-programs',
  '/equipment',
  '/maintenance-activities',
  '/pm-plans',
  // Equipment folders (issue #92): one with a plan, one without, and a retired one (read-only).
  '/pm-plans/e1',
  '/pm-plans/e3',
  '/pm-plans/e2',
  '/pm-schedule/daily',
  '/pm-schedule/overview',
  '/pm-dashboard',
  // Production QC (issue #119): the catalog, the shelf, a folder in service and a retired one
  // (read-only), the inspection page and the plant-wide records.
  '/qc-activities',
  '/qc-equipment',
  '/qc-equipment/e1',
  '/qc-equipment/e2',
  '/qc-inspection',
  '/qc-executions',
  // Finance area 6: the sales cash plan, its figures, notices and decisions all present.
  '/finance/sales-plan',
  // Finance area 8: what to follow up, its first group open; and the cheques due from today on.
  '/finance/follow-ups',
  '/finance/cheques',
  // The triage of receipts, one in each state.
  '/finance/receipt-triage',
  // Finance area 0 (ADR 0012), with finance switched on by the `/api/features` stub: a pro-forma
  // with no validity date and one whose customer matches no detail account are among its rows.
  // Area 1 added the «وضعیت» filter and the status and flag pills to it, and a pro-forma's page:
  // one awaiting approval with every flag and a history, and one approved, expiring soon.
  // Area 2 added the settlement sections: empty on the first, filled on the second (terms, a
  // schedule with an undated delivery, an active and an out obligation, both new flags).
  '/finance/proformas',
  '/finance/proformas/1',
  '/finance/proformas/2',
  // Area 3b: the invoices without a pro-forma, and three of them: one with terms, an obligation out,
  // a history and every flag; one whose customer has open pro-formas, with nothing entered yet; and
  // one Nosa dropped, its terms locked by what is paid.
  '/finance/invoices',
  '/finance/invoices/inv-1',
  '/finance/invoices/inv-2',
  '/finance/invoices/inv-3',
  // Area 7: one wholly of pro-formas, with a page only for what was returned of it.
  '/finance/invoices/inv-5',
  // Area 4: the customer accounts, and one account with every section filled — a line, a split
  // cheque, a receipt Nosa no longer holds, a return in each state (area 7), an obligation,
  // an allocation, a history — its flags up and credit to spend. Pro-forma 2's prepayment shows what settles it.
  '/finance/customer-accounts',
  '/finance/customer-accounts/02%2F1%2F002',
];

/**
 * Every route is audited once per colour scheme, because half of what this gate checks is contrast
 * and the app has two sets of colours. `mat.theme()` emits every colour token as a CSS
 * `light-dark()` pair (see src/styles/_theme.scss), so the dark scheme is not a variant someone
 * opted into — it is what any visitor whose OS prefers dark actually sees, and it was ungraded
 * until this list existed.
 *
 * Both schemes are named explicitly rather than letting one of them ride on Chromium's default.
 * The default is a property of the runner, not a decision of ours: a CI image or a developer's
 * machine that preferred dark would silently change which half of the palette this gate covers,
 * and the run would still be green either way. Naming both removes the question.
 */
const colourSchemes = ['light', 'dark'] as const;

/**
 * The rules the gate enforces: every axe rule that maps to a WCAG A or AA success criterion,
 * and nothing else. `best-practice` is excluded because its rules (`region`,
 * `page-has-heading-one`, `heading-order`) are editorial rather than normative, and AAA and
 * `experimental` because they exceed the AA bar this project sets — an axe upgrade that adds
 * an experimental rule must not turn CI red on its own.
 *
 * Note what a green run does not prove: axe detects roughly a third of WCAG failures. See the
 * accessibility section of ../CLAUDE.md for the review checklist covering the rest. In particular
 * a form's *error* state is not reachable by navigation, so nothing here grades it.
 */
const wcagAaTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** A count tells you nothing. Print the rule, why it matters, and which elements broke it. */
function describeViolations(violations: Result[]): string {
  return violations
    .map((violation) => {
      const elements = violation.nodes
        .map((node) => `      ${node.target.join(' ')}\n        ${node.failureSummary}`)
        .join('\n');

      return [
        `  ${violation.id} (${violation.impact}) — ${violation.help}`,
        `    ${violation.helpUrl}`,
        elements,
      ].join('\n');
    })
    .join('\n\n');
}

/**
 * Resolves once the page's DOM has stopped changing for `quietMs`, or after `ceilingMs` regardless.
 *
 * `app-root` being non-empty is not "rendered". Angular is zoneless here, so a lazily routed page is
 * built in two steps separated by a scheduled task: its elements are *created* when the router
 * activates it (Material has already given each `matInput` its `mat-input-N` id), and its bindings —
 * a form field's `<label for>`, a combobox's `aria-expanded`/`aria-controls` — are only *written* in
 * the change-detection pass that follows. Chromium can hand control to axe between the two, and axe
 * then grades a half-built page: "form elements must have labels" on inputs that are labelled a
 * frame later. A real visitor never sees that frame as a state, so it is not what this gate is for.
 *
 * Angular's own `Testability` cannot answer "is it settled" (it is zone-based, and always reports
 * stable without a zone), hence watching the DOM. Neither the quiet window nor the ceiling hides a
 * defect: a page that is still unlabelled once it has stopped changing fails exactly as before.
 */
async function waitForRenderToSettle(page: Page, quietMs = 300, ceilingMs = 5000): Promise<void> {
  await page.evaluate(
    ([quiet, ceiling]) =>
      new Promise<void>((resolve) => {
        let quietTimer: ReturnType<typeof setTimeout>;
        const finish = (): void => {
          observer.disconnect();
          clearTimeout(quietTimer);
          clearTimeout(ceilingTimer);
          resolve();
        };
        const observer = new MutationObserver(() => {
          clearTimeout(quietTimer);
          quietTimer = setTimeout(finish, quiet);
        });
        const ceilingTimer = setTimeout(finish, ceiling);
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
        quietTimer = setTimeout(finish, quiet);
      }),
    [quietMs, ceilingMs] as const,
  );
}

/** The stubbed records the request's `?<key>=` asks for, or all of them without one. */
function ofQuery<K extends string, T extends Record<K, string>>(
  route: Route,
  key: K,
  records: readonly T[],
): readonly T[] {
  const wanted = new URL(route.request().url()).searchParams.get(key);
  return wanted === null ? records : records.filter((record) => record[key] === wanted);
}

async function auditRoute(
  page: Page,
  route: string,
  colorScheme: (typeof colourSchemes)[number],
  reachState?: (page: Page) => Promise<void>,
): Promise<void> {
  // Before `goto`, so the first paint is already in the target scheme. Emulating afterwards would
  // work too — `light-dark()` re-resolves on the media change — but it leaves a frame in the other
  // scheme, and there is no reason to give the audit a transitional state to race with.
  await page.emulateMedia({ colorScheme });

  await page.goto(route);
  // `goto` resolves on load, but Angular renders after it. Without this the audit would
  // grade an empty <app-root> and pass without having looked at anything.
  await expect(page.locator('app-root')).not.toBeEmpty();
  // ...and non-empty is only the shell. Wait for the page itself to finish its two-step render.
  await waitForRenderToSettle(page);
  // A state navigation alone cannot reach (a panel opened by a click), driven before grading.
  if (reachState !== undefined) {
    await reachState(page);
    await waitForRenderToSettle(page);
  }

  const { violations } = await new AxeBuilder({ page }).withTags(wcagAaTags).analyze();

  // Assert on the rule ids, not the violation objects: the diff stays one line per broken
  // rule instead of a hundred lines of axe's JSON, and the detail is in the message above it.
  expect(
    violations.map((violation) => violation.id),
    `\n${describeViolations(violations)}\n`,
  ).toEqual([]);
}

for (const route of publicRoutes) {
  for (const colourScheme of colourSchemes) {
    test(`${route} has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
      page,
    }) => {
      await auditRoute(page, route, colourScheme);
    });
  }
}

// A session is seeded with `page.addInitScript` — SessionStore reads its keys as it is constructed,
// and the guard redirects on the very first navigation, so the keys must exist before any page
// script runs. The token has to be a readable JWT received just now, by the browser's own clock, or
// SessionStore discards it and every route below quietly audits the login page instead — and the one call each page makes is stubbed with `page.route`, fulfilled inside the
// browser so the audit never reaches the backend. Both endpoints are stubbed for every route in this
// list: each page only ever calls its own, so stubbing the other is harmless and this list needs no
// per-route mapping. This proves the page's markup is accessible, not that any particular real
// payload is; see ../CLAUDE.md's Accessibility section for that trade-off.
/** One correction of a daily BOM (issue #73), as the report and the dashboard both send it. */
const SAMPLE_EDIT_HISTORY = [
  {
    editedBy: 'کاربر نمونه',
    editedAt: '2026-06-22T05:30:00.000Z',
    reason: 'خطای ترازو',
    heading:
      'کاربر کاربر نمونه در 1405/04/01 ساعت 09:00 به علت خطای ترازو تغییرات زیر را انجام داد',
    changes: ['وزن جز مغزی نمونه مواد اولیه مادهٔ اولیهٔ نمونه از 3 به 1.25 تغییر کرد'],
  },
];

/** Finance area 7: a sales return in each state its table shows, of pro-forma 2's invoice 10347. */
const SAMPLE_RETURN = {
  reference: 'ret-7811-1',
  inNosa: true,
  number: '7811',
  date: '2027-01-10',
  amount: 20000000,
  invoice: { reference: 'inv-5', number: '10347' },
  proforma: { reference: '2', number: '1405090801' },
  detailCode: '02/1/002',
  status: 'undecided',
  flags: ['undecided-return'],
  blockedBy: null,
  proposal: {
    reduction: 14000000,
    credit: 6000000,
    mayForecast: true,
    proformaVersion: 4,
    rows: [
      {
        obligationId: 'o-12',
        title: 'قسط 2 فاکتور 10347',
        dueDate: '2027-02-21',
        stillOwed: 7000000,
        amount: 7000000,
      },
      {
        obligationId: 'o-11',
        title: 'قسط 1 فاکتور 10347',
        dueDate: '2027-01-22',
        stillOwed: 7000000,
        amount: 7000000,
      },
    ],
  },
  decision: null,
};
const SAMPLE_LOST_RETURN = {
  ...SAMPLE_RETURN,
  reference: 'ret-7700-1',
  inNosa: false,
  number: null,
  date: null,
  amount: null,
  status: 'decided',
  flags: ['return-mismatch'],
  proposal: null,
  decision: {
    id: 'd-2',
    reduction: 1000000,
    credit: 2000000,
    forecast: { amount: 3000000, date: '2027-01-30' },
    by: 'کاربر نمونه',
    at: '2027-01-02T05:30:00.000Z',
    proformaVersion: 4,
  },
};
const SAMPLE_RETURNS = [
  SAMPLE_RETURN,
  {
    ...SAMPLE_RETURN,
    reference: 'ret-7812-1',
    number: '7812',
    blockedBy: 'customer-mismatch',
    proposal: null,
  },
  {
    ...SAMPLE_RETURN,
    reference: 'ret-7600-1',
    number: '7600',
    invoice: null,
    proforma: null,
    status: 'before-start',
    flags: ['return-before-start'],
    proposal: null,
  },
  {
    ...SAMPLE_LOST_RETURN,
    reference: 'ret-7790-1',
    inNosa: true,
    number: '7790',
    date: '2027-01-02',
    amount: 3000000,
    invoice: { reference: 'inv-1', number: '10801' },
    proforma: null,
    flags: [],
  },
  SAMPLE_LOST_RETURN,
];
const SAMPLE_RETURN_REF = {
  reference: 'ret-7790-1',
  number: '7790',
  invoice: { reference: 'inv-1', number: '10801' },
};

/** Finance area 1: the pro-formas whose page is audited, by reference. */
/** Finance area 7b: an ending that releases a prepayment and gives part of it back as credit. */
const SAMPLE_ENDING = {
  blockedBy: null,
  released: 24000000,
  toCredit: 14000000,
  rows: [{ obligationId: 'o-1', title: 'پیش‌پرداخت', released: 24000000, toCredit: 14000000 }],
};

/** A void gives every payment back and releases nothing. */
const SAMPLE_VOIDING = {
  blockedBy: null,
  released: 0,
  toCredit: 23000000,
  rows: [{ obligationId: 'o-1', title: 'پیش‌پرداخت', released: 0, toCredit: 23000000 }],
};

/** The pro-formas number 1 can be linked to: one it can, one replaced already, one blocked. */
const SAMPLE_LINK_CANDIDATES = {
  items: [
    {
      reference: '2',
      number: '1405090801',
      date: '2026-11-29',
      finalAmount: 165920000,
      status: 'approved',
      replacement: { endsAs: 'closed', ending: SAMPLE_ENDING, refusal: null },
      addOn: { refusal: null },
    },
    {
      reference: '3',
      number: '1405082101',
      date: '2026-11-12',
      finalAmount: 60000000,
      status: 'void',
      replacement: { endsAs: null, ending: null, refusal: 'already-replaced' },
      addOn: { refusal: 'void' },
    },
    {
      reference: '4',
      number: '1405081901',
      date: '2026-11-10',
      finalAmount: 80000000,
      status: 'approved',
      replacement: {
        endsAs: 'void',
        ending: { blockedBy: 'bounced-cheque', released: 0, toCredit: 0, rows: [] },
        refusal: null,
      },
      addOn: { refusal: null },
    },
  ],
};

const SAMPLE_PROFORMA_LINES = {
  items: [
    {
      kind: 'goods',
      goodsCode: '101',
      title: 'کابل نمونه ۲×۱٫۵',
      quantity: '12.5',
      unit: 'متر',
      unitPrice: 100000,
      discount: 50000,
      tax: 90000,
      fare: 10000,
      amount: 1300000,
    },
    {
      kind: 'adjustment',
      goodsCode: null,
      title: 'هزینه بسته‌بندی',
      quantity: null,
      unit: null,
      unitPrice: null,
      discount: 0,
      tax: 0,
      fare: 0,
      amount: 250000,
    },
  ],
  total: 1550000,
};

const SAMPLE_PROFORMAS: Readonly<Record<string, object>> = {
  // Awaiting approval, every flag up, a history of an approval and its step back.
  '1': {
    reference: '1',
    number: '1405091401',
    date: '2026-12-05',
    validUntil: null,
    customer: { detailCode: null, name: 'بازرگانی نمونه' },
    finalAmount: 168520000,
    status: 'awaiting',
    approvalDate: null,
    flags: ['expired', 'no-validity-date', 'no-detail-code'],
    invoiceCount: 0,
    allowedMoves: ['approve', 'void'],
    version: 2,
    nosaPaymentMethod: null,
    nosaDescription: null,
    settlementTerms: null,
    deliveries: [],
    obligations: [],
    // Finance area 7b: nothing linked yet, and both links on offer.
    canLink: true,
    history: [
      {
        move: 'step-back',
        fromStatus: 'approved',
        toStatus: 'awaiting',
        by: 'کاربر نمونه',
        at: '2026-12-07T08:00:00.000Z',
        reason: 'تاریخ تأیید اشتباه ثبت شده بود',
        approvalDate: null,
      },
      {
        move: 'approve',
        fromStatus: 'awaiting',
        toStatus: 'approved',
        by: 'کاربر نمونه',
        at: '2026-12-06T06:30:00.000Z',
        reason: null,
        approvalDate: '2026-12-06',
      },
    ],
  },
  // Approved, expiring soon, never moved since — so its history is the empty note.
  '2': {
    reference: '2',
    number: '1405090801',
    date: '2026-11-29',
    validUntil: '2026-12-11',
    customer: { detailCode: '02/1/002', name: 'الکتریک نمونه' },
    finalAmount: 165920000,
    status: 'approved',
    approvalDate: '2026-12-01',
    flags: [
      'expires-soon',
      'incomplete-terms',
      'obligations-mismatch',
      'invoice-to-convert',
      'customer-mismatch',
      'bounced-cheque',
      'bounced-cheque-awaiting',
    ],
    invoiceCount: 2,
    allowedMoves: ['step-back', 'void', 'close'],
    history: [],
    // Finance area 7b: money that a void or a close moves, and a link on each side, one lost by Nosa.
    endings: { void: SAMPLE_VOIDING, close: SAMPLE_ENDING },
    link: {
      kind: 'add-on',
      reference: '1',
      number: '1405091401',
      status: 'awaiting',
      holder: '2',
      holderVersion: 4,
      reason: null,
      by: 'کاربر نمونه',
      at: '2026-12-07T08:00:00.000Z',
    },
    linkedFrom: [
      {
        kind: 'replacement',
        reference: 'proforma-lost',
        number: null,
        status: 'approved',
        holder: 'proforma-lost',
        holderVersion: 1,
        reason: 'تغییر سایز کابل به درخواست مشتری',
        by: 'کاربر نمونه',
        at: '2026-12-08T08:00:00.000Z',
      },
    ],
    version: 4,
    nosaPaymentMethod: '۳۰ درصد پیش پرداخت، الباقی چک',
    nosaDescription: 'تحویل در دو مرحله',
    settlementTerms: {
      terms: [
        {
          title: 'پیش‌پرداخت',
          prepayment: true,
          amountKind: 'percentage',
          amount: 30,
          resolvedAmount: 49776000,
          methods: ['cash'],
          dueBasis: 'after-approval',
          dueDate: null,
          dueDays: 3,
          deliveryNumber: null,
          dueOn: '2026-12-04',
        },
        {
          title: 'قسط 1',
          prepayment: false,
          amountKind: 'remainder',
          amount: null,
          resolvedAmount: 116144000,
          methods: ['cheque', 'credit'],
          dueBasis: 'after-invoice',
          dueDate: null,
          dueDays: 30,
          deliveryNumber: 2,
          dueOn: null,
        },
      ],
      total: 165920000,
      finalAmount: 165920000,
      complete: true,
    },
    deliveries: [
      { number: 1, date: '2026-12-26', note: 'مرحله اول' },
      { number: 2, date: null, note: null },
    ],
    obligations: [
      {
        termTitle: 'پیش‌پرداخت',
        kind: 'firm',
        amount: 49776000,
        dueDate: '2026-12-04',
        methods: ['cash'],
        state: 'active',
        outReason: null,
        outAt: null,
        // Finance area 4: settled by an allocation and a credit spend.
        settled: 23000000,
        stillOwed: 26776000,
        settlements: [
          {
            id: 'a-1',
            kind: 'allocation',
            amount: 13000000,
            accountDetailCode: '02/1/002',
            receipt: {
              reference: 'rcp-520-1',
              label: 'دریافت سند 520',
              description: 'واریز به ملی 6007',
              inNosa: true,
            },
          },
          {
            id: 's-1',
            kind: 'credit-spend',
            amount: 10000000,
            accountDetailCode: '02/1/002',
            receipt: null,
          },
        ],
      },
      {
        termTitle: 'پیش‌پرداخت',
        kind: 'forecast',
        amount: 40000000,
        dueDate: '2026-12-01',
        methods: ['cash'],
        state: 'out',
        outReason: 'terms-changed',
        outAt: '2026-12-02T08:00:00.000Z',
      },
      // Finance area 3: a firm obligation from an invoice Nosa no longer has.
      {
        id: 'o-3',
        termTitle: 'قسط 1',
        kind: 'firm',
        amount: 7000000,
        dueDate: '2027-01-22',
        methods: ['cheque'],
        state: 'active',
        outReason: null,
        outAt: null,
        invoice: { reference: 'inv-10301', number: null },
        outInvoice: null,
      },
      {
        id: 'o-returned',
        termTitle: 'پیش‌بینی مرجوعی 7790',
        kind: 'forecast',
        amount: 7000000,
        dueDate: '2027-01-22',
        methods: ['cheque'],
        state: 'active',
        outReason: null,
        outAt: null,
        invoice: null,
        outInvoice: null,
      },
    ],
    // Finance area 3: one invoice to convert, one converted that Nosa no longer links.
    invoices: [
      {
        reference: 'inv-10347',
        number: '10347',
        date: '2026-12-23',
        amountForProforma: 20000000,
        totalAmount: 24000000,
        linked: true,
        status: 'not-converted',
        canConvert: true,
        canUndo: false,
        returns: [SAMPLE_RETURN],
      },
      {
        reference: 'inv-10301',
        number: null,
        date: null,
        amountForProforma: null,
        totalAmount: null,
        linked: false,
        status: 'converted',
        canConvert: false,
        canUndo: true,
        returns: [SAMPLE_LOST_RETURN],
      },
    ],
  },
};

/**
 * Finance area 3b: the invoices without a pro-forma, newest first, each row and page of one fixture.
 * `inv-1` has terms with every flag up; `inv-2` nothing entered and two open pro-formas; `inv-3` left
 * Nosa while partly paid.
 */
const SAMPLE_INVOICES: Record<string, object> = {
  'inv-1': {
    reference: 'inv-1',
    inNosa: true,
    number: '10801',
    date: '2026-12-25',
    customer: { detailCode: '02/1/002', name: 'الکتریک نمونه' },
    amount: 50000000,
    totalAmount: 60000000,
    status: 'with-terms',
    stillOwed: 50000000,
    flags: [
      'invoice-mismatch',
      'customer-mismatch',
      'no-detail-code',
      'bounced-cheque',
      'bounced-cheque-awaiting',
    ],
    version: 2,
    terms: [
      {
        title: 'قسط 1',
        amountKind: 'percentage',
        amount: 40,
        methods: ['cash'],
        dueBasis: 'after-invoice',
        dueDate: null,
        dueDays: 0,
      },
      {
        title: 'قسط 2',
        amountKind: 'remainder',
        amount: null,
        methods: ['cash', 'cheque'],
        dueBasis: 'date',
        dueDate: '2027-02-22',
        dueDays: null,
      },
    ],
    obligations: [
      {
        id: 'o-1',
        title: 'قسط 1',
        amount: 20000000,
        dueDate: '2026-12-25',
        methods: ['cash'],
        state: 'active',
        settled: 0,
        stillOwed: 20000000,
        settlements: [],
      },
      {
        id: 'o-2',
        title: 'قسط 2',
        amount: 30000000,
        dueDate: '2027-02-22',
        methods: ['cash', 'cheque'],
        state: 'active',
        settled: 0,
        stillOwed: 30000000,
        settlements: [],
      },
      {
        id: 'o-0',
        title: 'قسط 1',
        amount: 50000000,
        dueDate: '2026-12-25',
        methods: ['cash'],
        state: 'out',
        settled: 0,
        stillOwed: 50000000,
        settlements: [],
      },
    ],
    openProformas: [],
    canSaveTerms: true,
    canRemoveTerms: true,
    history: [
      {
        action: 'change-terms',
        by: 'کاربر نمونه',
        at: '2026-12-31T06:30:00.000Z',
        reason: 'مشتری چک داد',
      },
      {
        action: 'register-terms',
        by: 'کاربر نمونه',
        at: '2026-12-31T05:30:00.000Z',
        reason: null,
      },
    ],
  },
  'inv-2': {
    reference: 'inv-2',
    inNosa: true,
    number: '10800',
    date: '2026-12-24',
    customer: { detailCode: '02/1/001', name: 'بازرگانی نمونه' },
    amount: 35000000,
    totalAmount: 35000000,
    status: 'without-terms',
    stillOwed: null,
    flags: [],
    version: 0,
    terms: null,
    obligations: [],
    openProformas: [
      { proformaReference: 'k-1', proformaNumber: '1405090201', amount: 12117600000 },
      { proformaReference: 'k-2', proformaNumber: '1405090801', amount: 80000000 },
    ],
    canSaveTerms: true,
    canRemoveTerms: false,
    history: [],
  },
  'inv-3': {
    reference: 'inv-3',
    inNosa: false,
    number: null,
    date: null,
    customer: null,
    amount: null,
    totalAmount: null,
    status: 'with-terms',
    stillOwed: 7000000,
    flags: ['invoice-mismatch'],
    version: 1,
    terms: [
      {
        title: 'قسط 1',
        amountKind: 'remainder',
        amount: null,
        methods: ['cash'],
        dueBasis: 'after-invoice',
        dueDate: null,
        dueDays: 30,
      },
    ],
    obligations: [
      {
        id: 'o-3',
        title: 'قسط 1',
        amount: 10000000,
        dueDate: '2027-01-20',
        methods: ['cash'],
        state: 'active',
        settled: 3000000,
        stillOwed: 7000000,
        settlements: [
          {
            id: 's-1',
            kind: 'credit-spend',
            amount: 1000000,
            accountDetailCode: '02/1/001',
            receipt: null,
          },
          {
            id: 's-2',
            kind: 'credit-spend',
            amount: 2000000,
            accountDetailCode: '02/1/002',
            receipt: null,
          },
        ],
      },
    ],
    openProformas: [],
    canSaveTerms: false,
    canRemoveTerms: false,
    history: [
      {
        action: 'register-terms',
        by: 'کاربر نمونه',
        at: '2026-12-21T05:30:00.000Z',
        reason: null,
      },
    ],
  },
};

/** Paid from one account, then moved to another customer in Nosa: both notes link the paying account. */
SAMPLE_INVOICES['inv-4'] = {
  ...SAMPLE_INVOICES['inv-3'],
  reference: 'inv-4',
  inNosa: true,
  number: '10804',
  date: '2026-12-21',
  customer: { detailCode: '02/1/002', name: 'الکتریک نمونه' },
  amount: 10000000,
  totalAmount: 10000000,
  flags: ['customer-mismatch'],
};

/** Area 7: wholly of pro-formas, so not in the list; its page says what was returned of it. */
SAMPLE_INVOICES['inv-5'] = {
  ...SAMPLE_INVOICES['inv-2'],
  reference: 'inv-5',
  number: '10347',
  date: '2026-12-23',
  customer: { detailCode: '02/1/002', name: 'الکتریک نمونه' },
  amount: 0,
  totalAmount: 24000000,
  flags: ['undecided-return', 'return-mismatch'],
  openProformas: [],
  canSaveTerms: false,
  returns: [SAMPLE_RETURN, SAMPLE_LOST_RETURN],
};

/** How many links to paying accounts each shows: every payer beside the lock, or that and the warning. */
const PAID_ELSEWHERE = [
  { invoice: 'inv-3', links: 2 },
  { invoice: 'inv-4', links: 2 },
] as const;

/** Finance area 4: the account audited, «02/1/002» — every section filled, every flag up. */
const SAMPLE_RECEIPT_REF = {
  reference: 'rcp-520-1',
  label: 'دریافت سند 520',
  description: 'واریز به ملی 6007',
  inNosa: true,
};
/** A debt from before finance's start date: no pro-forma and no invoice behind it. */
const SAMPLE_OPENING_REF = {
  proformaReference: null,
  proformaNumber: null,
  invoiceReference: null,
  invoiceNumber: null,
  opening: true,
  openingDueDate: '2027-01-05',
  obligationId: 'oo-1',
  title: 'تعهد اولیه',
};

const SAMPLE_OBLIGATION_REF = {
  proformaReference: '2',
  proformaNumber: '1405090801',
  invoiceReference: null,
  invoiceNumber: null,
  opening: false,
  openingDueDate: null,
  obligationId: 'o-1',
  title: 'پیش‌پرداخت',
};
const SAMPLE_CUSTOMER_ACCOUNT = {
  detailCode: '02/1/002',
  name: 'الکتریک نمونه',
  version: 4,
  openingCredit: 5000000,
  creditBalance: 12000000,
  unallocated: 27000000,
  firmOutstanding: 46776000,
  flags: [
    'unallocated-receipt',
    'cheque-mismatch',
    'receipt-mismatch',
    'customer-mismatch',
    'bounced-cheque',
    'bounced-cheque-awaiting',
    'undecided-return',
    'return-mismatch',
    'return-before-start',
  ],
  returns: SAMPLE_RETURNS,
  receipts: [
    {
      reference: 'chq-530-594227',
      kind: 'cheque',
      inNosa: true,
      date: '2026-12-16',
      voucherNumber: '530',
      description: null,
      cheque: {
        number: '594227',
        bank: null,
        dueDate: '2027-01-22',
        state: 'in-hand',
        bouncedOn: null,
      },
      amount: 20000000,
      allocated: 0,
      toCredit: 0,
      unallocated: 20000000,
      flags: ['cheque-mismatch'],
      canAllocate: true,
      canMoveToCredit: true,
      canReturnToUnpaid: false,
      canAwaitCollection: false,
    },
    {
      reference: 'rcp-520-1',
      kind: 'cash',
      inNosa: true,
      date: '2026-12-15',
      voucherNumber: '520',
      description: 'واریز به ملی 6007',
      cheque: null,
      amount: 20000000,
      allocated: 13000000,
      toCredit: 0,
      unallocated: 7000000,
      flags: [],
      canAllocate: true,
      canMoveToCredit: true,
      canReturnToUnpaid: false,
      canAwaitCollection: false,
    },
    // Finance area 5: a cheque that bounced, undecided, and one awaiting collection.
    {
      reference: 'chq-512-594228',
      kind: 'cheque',
      inNosa: true,
      date: '2026-12-14',
      voucherNumber: '512',
      description: null,
      cheque: {
        number: '594228',
        bank: 'ملت',
        dueDate: '2026-12-19',
        state: 'bounced',
        bouncedOn: '2026-12-23',
      },
      amount: 8000000,
      allocated: 8000000,
      toCredit: 0,
      unallocated: 0,
      flags: ['bounced-cheque'],
      canAllocate: false,
      canMoveToCredit: false,
      canReturnToUnpaid: true,
      canAwaitCollection: true,
    },
    {
      reference: 'chq-512-594229',
      kind: 'cheque',
      inNosa: true,
      date: '2026-12-14',
      voucherNumber: '512',
      description: null,
      cheque: {
        number: '594229',
        bank: 'ملت',
        dueDate: '2026-12-19',
        state: 'handed-back',
        bouncedOn: '2026-12-23',
      },
      amount: 8000000,
      allocated: 8000000,
      toCredit: 0,
      unallocated: 0,
      flags: ['bounced-cheque-awaiting'],
      canAllocate: false,
      canMoveToCredit: false,
      canReturnToUnpaid: true,
      canAwaitCollection: false,
    },
    {
      reference: 'rcp-410-1',
      kind: null,
      inNosa: false,
      date: null,
      voucherNumber: null,
      description: null,
      cheque: null,
      amount: null,
      allocated: 0,
      toCredit: 0,
      unallocated: 0,
      flags: ['receipt-mismatch'],
      canAllocate: false,
      canMoveToCredit: false,
      canReturnToUnpaid: false,
      canAwaitCollection: false,
    },
  ],
  obligations: [
    {
      ...SAMPLE_OBLIGATION_REF,
      amount: 49776000,
      dueDate: '2026-12-04',
      methods: ['cash'],
      settled: 23000000,
      stillOwed: 26776000,
    },
    // Area 3b: an invoice's own, with no pro-forma to name.
    {
      proformaReference: null,
      proformaNumber: null,
      invoiceReference: 'inv-1',
      invoiceNumber: '10801',
      opening: false,
      openingDueDate: null,
      obligationId: 'o-9',
      title: 'قسط 1 فاکتور 10801',
      amount: 20000000,
      dueDate: '2026-12-25',
      methods: ['cash', 'cheque'],
      settled: 0,
      stillOwed: 20000000,
    },
    {
      ...SAMPLE_OPENING_REF,
      amount: 4000000,
      dueDate: '2027-01-05',
      methods: [],
      settled: 0,
      stillOwed: 4000000,
    },
  ],
  // Finance area 8: every kind and state of a statement's rows, with something released.
  statement: {
    rows: [
      {
        ...SAMPLE_OPENING_REF,
        amount: 4000000,
        dueDate: '2027-01-05',
        methods: [],
        settled: 0,
        released: 0,
        stillOwed: 4000000,
        kind: 'firm',
        state: 'open',
        counted: true,
      },
      {
        proformaReference: '20-1405090801',
        proformaNumber: '1405090801',
        invoiceReference: null,
        invoiceNumber: null,
        opening: false,
        openingDueDate: null,
        obligationId: 's-1',
        title: 'پیش‌پرداخت',
        amount: 49776000,
        dueDate: '2026-12-13',
        methods: ['cash', 'cheque'],
        settled: 3000000,
        released: 0,
        stillOwed: 46776000,
        kind: 'firm',
        state: 'overdue',
        counted: true,
      },
      {
        proformaReference: null,
        proformaNumber: null,
        invoiceReference: 'inv-1',
        invoiceNumber: '10800',
        opening: false,
        openingDueDate: null,
        obligationId: 's-2',
        title: 'قسط 1 فاکتور 10800',
        amount: 20000000,
        dueDate: '2026-12-20',
        methods: ['cash'],
        settled: 6000000,
        released: 14000000,
        stillOwed: 0,
        kind: 'firm',
        state: 'settled',
        counted: true,
      },
      {
        proformaReference: '20-1405080001',
        proformaNumber: null,
        invoiceReference: null,
        invoiceNumber: null,
        opening: false,
        openingDueDate: null,
        obligationId: 's-3',
        title: 'قسط 1',
        amount: 28000000,
        dueDate: '2027-01-25',
        methods: ['cheque'],
        settled: 0,
        released: 0,
        stillOwed: 28000000,
        kind: 'forecast',
        state: 'open',
        counted: false,
      },
    ],
    firm: {
      amount: 69776000,
      settled: 9000000,
      released: 14000000,
      stillOwed: 46776000,
      overdue: 46776000,
    },
    forecast: { amount: 0, settled: 0, released: 0, stillOwed: 0, overdue: 0 },
    invoicesWithoutTerms: { count: 2, amount: 15000000 },
  },
  settlements: [
    {
      id: 'a-1',
      kind: 'allocation',
      amount: 13000000,
      at: '2026-12-17T09:30:00.000Z',
      by: 'کاربر نمونه',
      receipt: SAMPLE_RECEIPT_REF,
      obligation: SAMPLE_OBLIGATION_REF,
    },
    {
      id: 's-1',
      kind: 'credit-spend',
      amount: 10000000,
      at: '2026-12-18T09:30:00.000Z',
      by: 'کاربر نمونه',
      receipt: null,
      obligation: SAMPLE_OBLIGATION_REF,
    },
    {
      id: 'r-1',
      kind: 'return-credit',
      amount: 2000000,
      at: '2027-01-02T05:30:00.000Z',
      by: 'کاربر نمونه',
      receipt: null,
      obligation: null,
      salesReturn: SAMPLE_RETURN_REF,
    },
  ],
  history: [
    {
      action: 'record-opening-obligation',
      by: 'کاربر نمونه',
      at: '2027-01-03T05:30:00.000Z',
      reason: 'بابت حساب قبلی',
      amount: 4000000,
      receipt: null,
      obligation: SAMPLE_OPENING_REF,
    },
    {
      action: 'decide-return',
      by: 'کاربر نمونه',
      at: '2027-01-02T05:30:00.000Z',
      reason: null,
      amount: 3000000,
      receipt: null,
      obligation: null,
      salesReturn: SAMPLE_RETURN_REF,
    },
    {
      action: 'await-cheque',
      by: 'کاربر نمونه',
      at: '2026-12-24T09:30:00.000Z',
      reason: 'مشتری قول وصول داد',
      amount: null,
      receipt: {
        reference: 'chq-512-594229',
        label: 'چک 594229',
        description: null,
        inNosa: true,
      },
      obligation: null,
    },
    {
      action: 'spend-credit',
      by: 'کاربر نمونه',
      at: '2026-12-18T09:30:00.000Z',
      reason: null,
      amount: 10000000,
      receipt: null,
      obligation: SAMPLE_OBLIGATION_REF,
    },
    {
      action: 'set-opening-credit',
      by: 'کاربر نمونه',
      at: '2026-12-16T09:30:00.000Z',
      reason: 'مانده پیش از تاریخ شروع',
      amount: 5000000,
      receipt: null,
      obligation: null,
    },
  ],
};

/** Finance area 3: the proposal for invoice 10347 of pro-forma 2 — a firm row, a forecast shrunk. */
const SAMPLE_CONVERSION_PROPOSAL = {
  invoice: {
    reference: 'inv-10347',
    number: '10347',
    date: '2026-12-23',
    amountForProforma: 20000000,
    totalAmount: 24000000,
  },
  prepaymentShare: 6000000,
  prepaymentShareLeft: 30000000,
  convertible: 14000000,
  firm: [
    {
      termPosition: 2,
      termTitle: 'قسط 1',
      amount: 14000000,
      dueDate: '2027-01-22',
      methods: ['cheque', 'credit'],
    },
  ],
  shrinks: [
    {
      obligationId: 'o-9',
      termTitle: 'قسط 1',
      currentAmount: 116144000,
      shrink: 14000000,
      remainingAmount: 102144000,
      remainderDueDate: '2027-01-25',
    },
  ],
  shrinkTotal: 14000000,
  surplus: 0,
  version: 4,
};

/** Finance area 8: `GET /api/finance/follow-ups`, a group with an amount and one without. */
const SAMPLE_FOLLOW_UPS = {
  items: [
    {
      kind: 'overdue-firm',
      date: '2026-12-06',
      amount: 30000000,
      customer: { detailCode: '02/1/002', name: 'الکتریک نمونه' },
      title: 'پیش‌پرداخت · 1405090801',
      proformaReference: '20-1405090801',
      invoiceReference: null,
    },
    {
      kind: 'proforma-missing',
      date: null,
      amount: 0,
      customer: null,
      title: 'پیش‌فاکتور 20-1405080001',
      proformaReference: null,
      invoiceReference: null,
    },
  ],
};

/** Finance area 8: `GET /api/finance/cheques`, one bounced and awaiting, one in hand, one overdue. */
const SAMPLE_CHEQUE = {
  reference: 'chq-1',
  number: '594227',
  customer: { detailCode: '02/1/002', name: 'الکتریک نمونه' },
  receivedOn: '2026-12-17',
  dueDate: '2027-01-22',
  amount: 8000000,
  unallocated: 0,
  state: 'bounced',
  bouncedOn: '2026-12-27',
  flag: 'bounced-cheque-awaiting',
};
const SAMPLE_CHEQUES = {
  receivedFrom: '2026-10-23',
  today: '2026-12-31',
  mismatchedLines: { count: 1, amount: 10000000 },
  items: [
    { ...SAMPLE_CHEQUE, reference: 'chq-0', number: '594300', dueDate: '2026-12-26' },
    SAMPLE_CHEQUE,
    {
      ...SAMPLE_CHEQUE,
      reference: 'chq-2',
      number: '594228',
      customer: { detailCode: '02/5/700', name: null },
      dueDate: '2027-02-21',
      state: 'in-hand',
      bouncedOn: null,
      flag: null,
    },
  ],
};

/** `GET /api/finance/receipt-triage`, a receipt in each state, one of them with its reason. */
const SAMPLE_TRIAGE_RECEIPT = {
  receipt: 'chq-1',
  voucherNumber: '530',
  date: '2026-12-17',
  detailCode: '02/1/002',
  customerName: 'الکتریک نمونه',
  kind: 'cheque',
  description: null,
  chequeNumber: '594227',
  chequeDueDate: '2027-01-22',
  amount: 8000000,
  state: 'pending',
  reason: null,
  version: 3,
};
const SAMPLE_TRIAGE = {
  rows: [
    SAMPLE_TRIAGE_RECEIPT,
    {
      ...SAMPLE_TRIAGE_RECEIPT,
      receipt: 'rcp-1',
      voucherNumber: '520',
      kind: 'cash',
      description: 'واریز به ملی 6007',
      chequeNumber: null,
      chequeDueDate: null,
      amount: 20000000,
      state: 'set-aside',
      reason: 'بابت خرید مس از مشتری است و به فروش ربطی ندارد',
    },
    {
      ...SAMPLE_TRIAGE_RECEIPT,
      receipt: 'rcp-2',
      voucherNumber: '550',
      kind: 'cash',
      description: 'واریز به ملت',
      chequeNumber: null,
      chequeDueDate: null,
      amount: 5000000,
      state: 'to-sales',
    },
  ],
  pendingTotal: { count: 1, amount: 8000000 },
};
const SAMPLE_TRIAGE_HISTORY = [
  { by: 'کاربر نمونه', at: '2026-12-31T08:00:00.000Z', kind: 'to-sales', reason: null },
  { by: 'خزانه‌دار نمونه', at: '2026-12-31T05:30:00.000Z', kind: 'set-aside', reason: 'وام شریک' },
];

/** Finance area 6: the sales cash plan, `GET /api/finance/sales-plan`, with every state on it. */
const SALES_PLAN_CUSTOMER = { detailCode: '02/1/002', name: 'الکتریک نمونه' };
const SAMPLE_SALES_PLAN = {
  by: 'month',
  from: '2026-12-22',
  to: '2027-02-19',
  dataUntil: '2027-02-24',
  rows: [
    {
      from: '2026-12-22',
      to: '2027-01-20',
      received: 1770379815710,
      cheques: 0,
      firm: 0,
      forecast: 0,
      unallocated: 12000000,
    },
    {
      from: '2027-01-21',
      to: '2027-02-19',
      received: 0,
      cheques: 8000000,
      firm: 7000000,
      forecast: 28000000,
      unallocated: 8000000,
    },
  ],
  totals: {
    received: 1770379815710,
    cheques: 8000000,
    firm: 7000000,
    forecast: 28000000,
    unallocated: 20000000,
  },
  entries: [
    {
      column: 'cheques',
      date: '2027-01-22',
      amount: 5000000,
      unallocated: 5000000,
      customer: SALES_PLAN_CUSTOMER,
      title: 'چک 594227',
      chequeState: 'passed-on',
      proformaReference: null,
      invoiceReference: null,
    },
    {
      column: 'cheques',
      date: '2027-01-25',
      amount: 3000000,
      unallocated: 3000000,
      customer: { detailCode: '02/5/700', name: null },
      title: 'چک 594300',
      chequeState: 'in-hand',
      proformaReference: null,
      invoiceReference: null,
    },
  ],
  decisions: [
    {
      kind: 'overdue-firm',
      dueDate: '2026-12-06',
      amount: 30000000,
      customer: SALES_PLAN_CUSTOMER,
      title: 'پیش‌پرداخت · 1405090801',
      proformaReference: '1',
      invoiceReference: null,
    },
    {
      kind: 'bounced-cheque',
      dueDate: '2026-12-26',
      amount: 6000000,
      customer: SALES_PLAN_CUSTOMER,
      title: 'چک 594301',
      proformaReference: null,
      invoiceReference: null,
    },
    {
      kind: 'proforma-missing',
      dueDate: null,
      amount: 4000000,
      customer: null,
      title: 'پیش‌فاکتور 20-1405080001',
      proformaReference: null,
      invoiceReference: null,
    },
    {
      kind: 'sales-invoice-mismatch',
      dueDate: null,
      amount: 7000000,
      customer: null,
      title: 'فاکتور inv-3',
      proformaReference: null,
      invoiceReference: 'inv-3',
    },
    {
      kind: 'undecided-return',
      dueDate: null,
      amount: 14000000,
      customer: SALES_PLAN_CUSTOMER,
      title: 'فاکتور 10347 · 1405090801',
      proformaReference: null,
      invoiceReference: null,
    },
  ],
  waiting: { unallocated: 20000000, credit: 7000000 },
  invoicesWithoutTerms: { count: 88, amount: 1770379815710 },
  customers: [SALES_PLAN_CUSTOMER, { detailCode: '02/5/700', name: null }],
};

async function seedAuthenticatedPage(page: Page): Promise<void> {
  await page.addInitScript(
    ({ tokenKey, receivedAtKey, token }) => {
      window.localStorage.setItem(tokenKey, token);
      window.localStorage.setItem(receivedAtKey, String(Date.now()));
    },
    {
      tokenKey: ACCESS_TOKEN_STORAGE_KEY,
      receivedAtKey: ACCESS_TOKEN_RECEIVED_AT_STORAGE_KEY,
      token: fakeAccessToken(),
    },
  );
  await page.route('**/api/users', (route) =>
    route.fulfill({
      json: [{ id: '1', name: 'کاربر نمونه', username: 'sample.user', role: 'system_admin' }],
    }),
  );
  // Registered after the '**/api/users' stub above, because Playwright consults routes in
  // reverse registration order — the broader glob would otherwise swallow this one and answer
  // "who am I" with an array. Every authenticated route needs it: the navigation drawer asks on
  // every page, not just the one whose data it is.
  await page.route('**/api/users/me', (route) =>
    route.fulfill({
      json: { id: '1', name: 'کاربر نمونه', username: 'sample.user', role: 'system_admin' },
    }),
  );
  // Every startup-toggled section on, so the drawer grades the finance folders and their pages render.
  await page.route('**/api/features', (route) => route.fulfill({ json: { finance: true } }));
  await page.route('**/api/finance/proformas', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            reference: '1',
            number: '1405091401',
            date: '2026-12-05',
            validUntil: null,
            customer: { detailCode: '02/1/001', name: 'بازرگانی نمونه' },
            finalAmount: 168520000,
            status: 'awaiting',
            approvalDate: null,
            flags: ['no-validity-date'],
            invoiceCount: 0,
          },
          {
            reference: '2',
            number: '1405090801',
            date: '2026-11-29',
            validUntil: '2026-12-11',
            customer: { detailCode: null, name: null },
            finalAmount: 165920000,
            status: 'approved',
            approvalDate: '2026-12-01',
            flags: [
              'expires-soon',
              'no-detail-code',
              'incomplete-terms',
              'obligations-mismatch',
              'bounced-cheque',
              'bounced-cheque-awaiting',
            ],
            invoiceCount: 2,
          },
          // Out of the default «باز» view; graded with «همه» chosen (`showEveryProforma`).
          {
            reference: '3',
            number: '1405080101',
            date: '2026-10-23',
            validUntil: '2026-11-02',
            customer: { detailCode: '02/1/003', name: 'سیم و کابل نمونه' },
            finalAmount: 98000000,
            status: 'void',
            approvalDate: null,
            flags: ['expired'],
            invoiceCount: 0,
          },
          {
            reference: '4',
            number: '1405070101',
            date: '2026-09-23',
            validUntil: '2026-10-03',
            customer: { detailCode: '02/1/004', name: 'الکتریک نمونه' },
            finalAmount: 54000000,
            status: 'closed',
            approvalDate: '2026-09-25',
            flags: [],
            invoiceCount: 1,
          },
        ],
      },
    }),
  );
  // Finance area 1: a pro-forma's page, by reference (the single `*` stops at the next `/`, so the
  // moves' POSTs under it fall through to their own stubs).
  await page.route('**/api/finance/proformas/*', (route) => {
    const reference = new URL(route.request().url()).pathname.split('/').pop();
    const proforma = SAMPLE_PROFORMAS[reference ?? ''];
    return proforma === undefined
      ? route.fulfill({
          status: 404,
          contentType: 'application/problem+json',
          json: { type: `${PROBLEMS}/proforma-not-found`, title: 'Not Found', status: 404 },
        })
      : route.fulfill({ json: proforma });
  });
  // A pro-forma's lines, every adjustment column shown and an addition with no goods among them.
  await page.route('**/api/finance/proformas/*/lines', (route) =>
    route.fulfill({ json: SAMPLE_PROFORMA_LINES }),
  );
  await page.route('**/api/finance/proformas/1/link-candidates', (route) =>
    route.fulfill({ json: SAMPLE_LINK_CANDIDATES }),
  );
  await page.route('**/api/finance/proformas/2/invoices/inv-10347/conversion-proposal', (route) =>
    route.fulfill({ json: SAMPLE_CONVERSION_PROPOSAL }),
  );
  // Finance area 6: the sales cash plan in every state — zero cells, a cheque, a pro-forma with no
  // customer, decisions that link and one that does not, and all three notices.
  await page.route(
    (url) => url.pathname === '/api/finance/sales-plan',
    (route) => route.fulfill({ json: SAMPLE_SALES_PLAN }),
  );
  // Finance area 3b: the invoices without a pro-forma, and one by reference.
  await page.route('**/api/finance/invoices', (route) =>
    route.fulfill({
      json: {
        items: Object.values(SAMPLE_INVOICES).filter(
          (invoice) => invoice !== SAMPLE_INVOICES['inv-5'],
        ),
      },
    }),
  );
  await page.route('**/api/finance/invoices/*', (route) => {
    const reference = new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill({ json: SAMPLE_INVOICES[reference ?? ''] });
  });
  // Finance area 4: the customer accounts, and one account by `?detailCode=` — matched on the
  // pathname, since a glob would have to spell out the query.
  await page.route('**/api/finance/customer-accounts', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            detailCode: '02/1/001',
            name: 'بازرگانی نمونه',
            unallocated: 0,
            creditBalance: 0,
            firmOutstanding: 0,
            flags: [],
          },
          {
            detailCode: '02/1/002',
            name: 'الکتریک نمونه',
            unallocated: 27000000,
            creditBalance: 12000000,
            firmOutstanding: 26776000,
            flags: [
              'unallocated-receipt',
              'customer-mismatch',
              'bounced-cheque',
              'bounced-cheque-awaiting',
            ],
          },
          {
            detailCode: '02/5/700',
            name: null,
            unallocated: 5000000,
            creditBalance: 0,
            firmOutstanding: 0,
            flags: ['unallocated-receipt'],
          },
        ],
      },
    }),
  );
  await page.route(
    (url) => url.pathname === '/api/finance/customer-account',
    (route) => route.fulfill({ json: SAMPLE_CUSTOMER_ACCOUNT }),
  );
  await page.route('**/api/finance/follow-ups', (route) =>
    route.fulfill({ json: SAMPLE_FOLLOW_UPS }),
  );
  await page.route('**/api/finance/cheques', (route) => route.fulfill({ json: SAMPLE_CHEQUES }));
  await page.route(
    (url) => url.pathname === '/api/finance/receipt-triage',
    (route) => route.fulfill({ json: SAMPLE_TRIAGE }),
  );
  await page.route(
    (url) => url.pathname === '/api/finance/receipt-triage/history',
    (route) => route.fulfill({ json: SAMPLE_TRIAGE_HISTORY }),
  );
  await page.route('**/api/materials', (route) =>
    route.fulfill({ json: [{ id: '1', name: 'مادهٔ اولیهٔ نمونه', code: 'RM-001' }] }),
  );
  await page.route('**/api/components', (route) =>
    route.fulfill({ json: [{ id: '1', name: 'جز نمونه' }] }),
  );
  // The product tree, the projection of the classification below (issue #149): the folder of a
  // family holding the folder of a value holding a product, beside a product not classified yet at
  // the root — so `/products` has folders, a classified product and the unclassified section to grade.
  await page.route('**/api/product-folders', (route) =>
    route.fulfill({
      json: [
        { id: 'f1', parentId: null, name: 'شبکه', code: '02', fullName: 'شبکه', fullCode: '02' },
        {
          id: 'f2',
          parentId: 'f1',
          name: 'UTP',
          code: '03',
          fullName: 'شبکه UTP',
          fullCode: '02/03',
        },
      ],
    }),
  );
  await page.route('**/api/products', (route) =>
    route.fulfill({
      json: [
        {
          id: '2',
          // Named automatically, so it has no name of its own and the tree shows its full one.
          name: '',
          code: '07',
          folderId: 'f2',
          fullName: 'شبکه UTP LEGRAND',
          fullCode: '02/03/07',
          naming: 'automatic',
          familyId: 'fam-1',
          familyName: 'شبکه',
          attributes: [
            { attributeId: 'a1', attributeName: 'نوع کابل', valueId: 'v1', valueName: 'UTP' },
            { attributeId: 'a2', attributeName: 'مارک', valueId: 'v3', valueName: 'LEGRAND' },
          ],
        },
        {
          id: '1',
          name: 'محصول نمونه',
          code: 'TMP-1',
          folderId: null,
          fullName: 'محصول نمونه',
          fullCode: 'TMP-1',
          naming: 'manual',
          familyId: null,
          familyName: null,
          attributes: [],
        },
      ],
    }),
  );
  await page.route('**/api/product-attributes', (route) =>
    route.fulfill({
      json: [
        {
          id: 'a1',
          name: 'نوع کابل',
          values: [
            { id: 'v1', name: 'UTP' },
            { id: 'v2', name: 'FTP' },
          ],
        },
        {
          id: 'a2',
          name: 'مارک',
          values: [
            { id: 'v3', name: 'LEGRAND' },
            { id: 'v4', name: 'NEXANS' },
          ],
        },
        {
          id: 'a3',
          name: 'نوع بسته بندی',
          values: [
            { id: 'v5', name: 'حلقه' },
            { id: 'v6', name: 'قرقره' },
          ],
        },
      ],
    }),
  );
  // Issue #152, switched on: the product form asks «روش ثبت», and the switch is drawn checked.
  await page.route('**/api/temporary-product-registration', (route) =>
    route.fulfill({
      json: route.request().method() === 'PUT' ? route.request().postDataJSON() : { enabled: true },
    }),
  );
  await page.route('**/api/product-families', (route) =>
    route.fulfill({
      json: [
        {
          id: 'fam-1',
          name: 'شبکه',
          productCount: 1,
          attributes: [
            { id: 'a1', name: 'نوع کابل' },
            { id: 'a2', name: 'مارک' },
          ],
          nameOrder: ['a1', 'a2'],
          allowedValues: [
            {
              attributeId: 'a1',
              branch: null,
              values: [
                { valueId: 'v1', name: 'UTP', showInName: true },
                { valueId: 'v2', name: 'FTP', showInName: true },
              ],
            },
            {
              attributeId: 'a2',
              branch: null,
              values: [{ valueId: 'v4', name: 'NEXANS', showInName: true }],
            },
            {
              attributeId: 'a2',
              branch: ['v1'],
              values: [
                { valueId: 'v3', name: 'LEGRAND', showInName: true },
                { valueId: 'v4', name: 'NEXANS', showInName: false },
              ],
            },
          ],
        },
        {
          id: 'fam-2',
          name: 'کواکسیال',
          productCount: 0,
          attributes: [
            { id: 'a1', name: 'نوع کابل' },
            { id: 'a2', name: 'مارک' },
          ],
          nameOrder: ['a1', 'a2'],
          allowedValues: [
            {
              attributeId: 'a1',
              branch: null,
              values: [{ valueId: 'v1', name: 'UTP', showInName: true }],
            },
          ],
        },
      ],
    }),
  );
  // The MIs (MI design): `/manufacturing-instructions` and `/products` list them, a product's
  // page reads its own (`?productId=`, hence the predicate), the daily-BOM form and the orders pick from
  // them. MI 1234 is the one every standard BOM, order and daily BOM below refers to.
  await page.route(
    (url) => url.pathname === '/api/manufacturing-instructions',
    (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({
            json: {
              items: ofQuery(route, 'productId', [
                {
                  id: 'mi-1',
                  miCode: '1234',
                  standardLength: 305,
                  productId: '1',
                  productName: 'محصول نمونه',
                  productCode: 'TMP-1',
                  components: [
                    {
                      componentId: '1',
                      name: 'جز نمونه',
                      materials: [{ materialId: '1', name: 'مادهٔ اولیهٔ نمونه' }],
                    },
                  ],
                  standardBomCount: 1,
                  currentStandardBomId: '1',
                },
                {
                  id: 'mi-2',
                  miCode: '5678',
                  standardLength: 500,
                  productId: '2',
                  productName: 'شبکه UTP LEGRAND',
                  productCode: '02/03/07',
                  components: [
                    {
                      componentId: '1',
                      name: 'جز نمونه',
                      materials: [{ materialId: '1', name: 'مادهٔ اولیهٔ نمونه' }],
                    },
                  ],
                  standardBomCount: 0,
                  currentStandardBomId: null,
                },
              ]),
            },
          })
        : route.fallback(),
  );
  await page.route(
    (url) => url.pathname === '/api/standard-boms',
    (route) =>
      route.fulfill({
        json: ofQuery(route, 'manufacturingInstructionId', [
          {
            id: '1',
            manufacturingInstructionId: 'mi-1',
            miCode: '1234',
            standardLength: 305,
            active: true,
            description: 'آنالیز استاندارد نمونه',
            productId: '1',
            productName: 'محصول نمونه',
            registeredAt: '2026-12-01T08:00:00.000Z',
            isCurrent: true,
            components: [
              {
                id: '1',
                name: 'جز نمونه',
                materials: [{ id: '1', name: 'مادهٔ اولیهٔ نمونه', weight: 150 }],
              },
            ],
          },
        ]),
      }),
  );
  // Orders (issue #101): `/orders` lists them; the daily-BOM form looks one up by its number. The
  // order the form finds holds the one standard BOM above, so its MI code is chosen for the visitor.
  // One order has daily BOMs, so a System Admin's delete confirmation would warn of them.
  await page.route('**/api/orders', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 'o1',
            orderNumber: 'SO-9999',
            miCodes: [
              {
                manufacturingInstructionId: 'mi-1',
                miCode: '1234',
                productId: '1',
                productName: 'محصول نمونه',
              },
            ],
            dailyBomCount: 2,
          },
          {
            id: 'o2',
            orderNumber: 'ORD-5002',
            miCodes: [
              {
                manufacturingInstructionId: 'mi-1',
                miCode: '1234',
                productId: '1',
                productName: 'محصول نمونه',
              },
              {
                manufacturingInstructionId: 'mi-2',
                miCode: '5678',
                productId: '2',
                productName: 'محصول دوم',
              },
            ],
            dailyBomCount: 0,
          },
        ],
      },
    }),
  );
  await page.route('**/api/orders/by-number/*', (route) =>
    route.fulfill({
      json: {
        id: 'o1',
        orderNumber: 'SO-9999',
        miCodes: [
          {
            manufacturingInstructionId: 'mi-1',
            miCode: '1234',
            productId: '1',
            productName: 'محصول نمونه',
          },
        ],
        dailyBomCount: 2,
      },
    }),
  );
  await page.route('**/api/boms/report/filter-options', (route) =>
    route.fulfill({
      json: {
        orderNumbers: ['ORD-1000'],
        trackingNumbers: ['TRK-1000'],
        brands: ['برند نمونه'],
        componentNames: ['جز نمونه'],
        miCodes: ['1234'],
        productNames: ['محصول نمونه'],
        registeredByUsers: ['کاربر نمونه'],
        approvalStatuses: ['approved', 'pending', 'rejected'],
        reviewers: ['کاربر نمونه'],
      },
    }),
  );
  await page.route('**/api/boms/report', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: '1',
            orderNumber: 'SO-1234',
            trackingNumber: 'TN-5678',
            registeredAt: '2026-06-22T04:00:00.000Z',
            registeredBy: 'کاربر نمونه',
            miCode: '1234',
            brand: 'برند نمونه',
            productName: 'محصول نمونه',
            approvalStatus: 'approved',
            reviewedBy: 'کاربر نمونه',
            managementNote: null,
            // Corrected once, so the row's menu offers «جزئیات ویرایش».
            editHistory: SAMPLE_EDIT_HISTORY,
          },
          {
            id: '2',
            orderNumber: 'SO-1235',
            trackingNumber: 'TN-5679',
            registeredAt: '2026-06-22T05:00:00.000Z',
            registeredBy: 'کاربر نمونه',
            miCode: '1234',
            brand: 'برند نمونه',
            productName: 'محصول نمونه',
            approvalStatus: 'pending',
            reviewedBy: null,
            managementNote: null,
          },
          {
            id: '3',
            orderNumber: 'SO-1236',
            trackingNumber: 'TN-5680',
            registeredAt: '2026-06-22T06:00:00.000Z',
            registeredBy: 'کاربر نمونه',
            miCode: '1234',
            brand: 'برند نمونه',
            productName: 'محصول نمونه',
            approvalStatus: 'rejected',
            reviewedBy: 'کاربر نمونه',
            managementNote: 'وزن نمونه خارج از محدوده است',
            // The latest of its tracking number, rejected, so the row carries its «نمونه گیری
            // مجدد» text button (issue #135).
            resamplable: true,
          },
        ],
        total: 3,
      },
    }),
  );
  await page.route('**/api/boms/dashboard', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            productId: '1',
            productName: 'محصول نمونه',
            dailyBomCount: 1,
            lastRegisteredAt: '2026-06-22T04:00:00.000Z',
          },
        ],
      },
    }),
  );
  await page.route('**/api/boms/dashboard/**/daily-boms', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: '1',
            orderNumber: 'SO-1234',
            trackingNumber: 'TN-5678',
            registeredAt: '2026-06-22T04:00:00.000Z',
            registeredBy: 'کاربر نمونه',
            description: 'توضیحات نمونه',
            miCode: '1234',
            approvalStatus: 'pending',
            reviewedBy: null,
            managementNote: null,
            // Corrected once, so the card shows its «جزئیات ویرایش» heading and list.
            editHistory: SAMPLE_EDIT_HISTORY,
            standardBomId: '1',
            score: 4,
            lines: [
              {
                componentId: 'c1',
                componentName: 'مغزی نمونه',
                materialId: 'm1',
                materialName: 'مادهٔ اولیهٔ نمونه',
                actualWeight: 1.25,
                standardWeight: 2.75,
                difference: 1.5,
              },
              {
                componentId: 'c2',
                componentName: 'روکش نمونه',
                materialId: 'm2',
                materialName: 'مادهٔ اولیهٔ دیگر',
                actualWeight: 3.5,
                standardWeight: 1,
                difference: 2.5,
              },
            ],
          },
          {
            id: '2',
            orderNumber: 'SO-1235',
            trackingNumber: 'TN-5679',
            registeredAt: '2026-06-22T05:00:00.000Z',
            registeredBy: 'کاربر نمونه',
            description: '',
            miCode: '1234',
            approvalStatus: 'rejected',
            reviewedBy: 'کاربر نمونه',
            managementNote: 'وزن نمونه خارج از محدوده است\nبار دوم بررسی شود',
            // Registered while its MI had no standard BOM: «بدون آنالیز استاندارد» (MI design).
            standardBomId: null,
            score: null,
            lines: [
              {
                componentId: 'c1',
                componentName: 'مغزی نمونه',
                materialId: 'm1',
                materialName: 'مادهٔ اولیهٔ نمونه',
                actualWeight: 2.5,
                standardWeight: null,
                difference: null,
              },
            ],
          },
        ],
      },
    }),
  );
  // Registering a daily BOM answers its id, which the preview dialog then reads its lines for.
  await page.route('**/api/boms', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 201, json: { id: '99' } })
      : route.fallback(),
  );
  // …and names it (issue #113: «ذخیره شد و در انتظار بررسی مدیریت است», product, order, tracking).
  await page.route('**/api/boms/99', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          json: {
            id: '99',
            productName: 'محصول نمونه',
            orderNumber: 'SO-9999',
            trackingNumber: 'TN-9999',
            miCode: '1234',
            approvalStatus: 'pending',
            components: [],
            editHistory: [],
          },
        })
      : route.fallback(),
  );
  await page.route('**/api/boms/*/weight-differences', (route) =>
    route.fulfill({
      json: {
        lines: [
          {
            componentId: 'c1',
            componentName: 'مغزی نمونه',
            materialId: 'm1',
            materialName: 'مادهٔ اولیهٔ نمونه',
            actualWeight: 3.5,
            standardWeight: 1,
            difference: 2.5,
          },
          {
            componentId: 'c1',
            componentName: 'مغزی نمونه',
            materialId: 'm2',
            materialName: 'مادهٔ اولیهٔ دیگر',
            actualWeight: 1.25,
            standardWeight: 2.75,
            difference: 1.5,
          },
          {
            componentId: 'c2',
            componentName: 'روکش نمونه',
            materialId: 'm3',
            materialName: 'مادهٔ اولیهٔ سوم',
            actualWeight: 2.5,
            standardWeight: 2.5,
            difference: 0,
          },
        ],
      },
    }),
  );
  await page.route('**/api/standard-boms/report/filter-options', (route) =>
    route.fulfill({
      json: {
        brands: ['برند نمونه'],
        activeStatuses: [true, false],
        productNames: ['محصول نمونه'],
        componentNames: ['جز نمونه'],
      },
    }),
  );
  await page.route('**/api/standard-boms/report', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: '1',
            manufacturingInstructionId: 'mi-1',
            miCode: '1234',
            productName: 'محصول نمونه',
            active: true,
            registeredAt: '2026-12-01T08:00:00.000Z',
            isCurrent: true,
          },
        ],
        total: 1,
      },
    }),
  );
  await page.route('**/api/audit-log', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: '1',
            occurredAt: '2026-06-22T09:45:00.000Z',
            actorName: 'کاربر نمونه',
            recordType: 'StandardBom',
            recordId: '66666666-6666-6666-6666-666666666666',
            action: 'Edited',
            shift: { date: '1405/04/01', name: 'صبح' },
          },
          // No shift program covers it.
          {
            id: '2',
            occurredAt: '2026-06-21T09:45:00.000Z',
            actorName: 'کاربر نمونه',
            recordType: 'User',
            recordId: '77777777-7777-7777-7777-777777777777',
            action: 'Registered',
            shift: null,
          },
        ],
        total: 2,
      },
    }),
  );
  await page.route('**/api/audit-log/*/changes', (route) =>
    route.fulfill({
      json: {
        changes: [{ field: 'standardLength', previousValue: '305', newValue: '310' }],
      },
    }),
  );
  await stubMaintenance(page);
  await stubPmDashboard(page);
  await stubQc(page);
  await stubShifts(page);
  // Unstubbed, it reaches whatever backend the dev server proxies to and comes back 401 for the
  // fake token — which ends the session, and the page under audit becomes the login page.
  await page.route('**/api/audit-log/filter-options', (route) =>
    route.fulfill({
      json: {
        actors: ['کاربر نمونه'],
        recordTypes: ['StandardBom', 'MaterialImport'],
        actions: ['Edited', 'Imported'],
      },
    }),
  );
}

/**
 * The QC pages (issue #119). Two records of one activity — the later with notes and an interval of a
 * day and more, the first with none («بدون سابقه قبلی») — and an activity never recorded («بدون
 * سابقه»), so every muted and plain cell is graded. Requests with query parameters (the records'
 * filters) are matched by pathname.
 */
async function stubQc(page: Page): Promise<void> {
  await page.route('**/api/qc-activities', (route) =>
    route.fulfill({
      json: [
        { id: 'q1', name: 'بازرسی ابعادی', assignedEquipmentCount: 12 },
        { id: 'q2', name: 'بازرسی ظاهری', assignedEquipmentCount: 10 },
        { id: 'q3', name: 'آزمون کشش', assignedEquipmentCount: 0 },
      ],
    }),
  );
  await page.route('**/api/qc-equipment', (route) =>
    route.fulfill({
      json: [
        { id: 'e1', name: 'اکسترودر نمونه', retired: false, assignedActivityCount: 2 },
        { id: 'e3', name: 'دستگاه بدون برنامه', retired: false, assignedActivityCount: 0 },
        { id: 'e2', name: 'دستگاه کنار گذاشته', retired: true, assignedActivityCount: 1 },
      ],
    }),
  );
  const activities = [
    { activityId: 'q1', activityName: 'بازرسی ابعادی', lastPerformedAt: '2026-09-24T08:50:00Z' },
    { activityId: 'q2', activityName: 'بازرسی ظاهری', lastPerformedAt: null },
  ];
  const folders: Record<string, object> = {
    e1: { id: 'e1', name: 'اکسترودر نمونه', retired: false, activities },
    e2: { id: 'e2', name: 'دستگاه کنار گذاشته', retired: true, activities: activities.slice(0, 1) },
  };
  const folderOf = (url: string) =>
    folders[new URL(url).pathname.split('/').pop() ?? ''] ?? folders['e1'];
  await page.route('**/api/qc-equipment/*', (route) =>
    route.fulfill({ json: folderOf(route.request().url()) }),
  );
  await page.route('**/api/qc-inspections', (route) =>
    route.fulfill({
      json: [
        folders['e1'],
        {
          id: 'e4',
          name: 'اکسترودر دوم',
          retired: false,
          activities: [{ activityId: 'q1', activityName: 'بازرسی ابعادی', lastPerformedAt: null }],
        },
      ],
    }),
  );
  await page.route('**/api/qc-inspections/*', (route) =>
    route.fulfill({ json: folderOf(route.request().url()) }),
  );
  const execution = {
    equipmentId: 'e1',
    equipmentName: 'اکسترودر نمونه',
    activityId: 'q1',
    activityName: 'بازرسی ابعادی',
    performedById: '1',
    performedByName: 'کاربر نمونه',
  };
  await page.route(
    (url) => url.pathname === '/api/qc-executions/search',
    (route) =>
      route.fulfill({
        json: {
          executions: [
            {
              ...execution,
              id: 'x2',
              performedAt: '2026-09-24T08:50:00.000Z',
              trackingNumber: 'TR-101',
              result: 'issue',
              notes: 'خراش جزئی روی سطح',
              previousPerformedAt: '2026-09-23T05:30:00.000Z',
              intervalMinutes: 1640,
            },
            {
              ...execution,
              id: 'x1',
              performedAt: '2026-09-23T05:30:00.000Z',
              trackingNumber: 'TR-100',
              result: 'ok',
              notes: null,
              previousPerformedAt: null,
              intervalMinutes: null,
            },
          ],
          counts: [{ ...execution, count: 12 }],
        },
      }),
  );
  await page.route('**/api/qc-executions/filter-options', (route) =>
    route.fulfill({
      json: {
        equipment: [
          { id: 'e1', name: 'اکسترودر نمونه', retired: false },
          { id: 'e2', name: 'دستگاه کنار گذاشته', retired: true },
        ],
        activities: [
          { id: 'q1', name: 'بازرسی ابعادی' },
          { id: 'q2', name: 'بازرسی ظاهری' },
        ],
        performers: [{ id: '1', name: 'کاربر نمونه' }],
      },
    }),
  );
  // The inspection monitoring dashboard (issue #145), as it opens: «روز قبلی», whose shifts are apart
  // here, so that every state of the page is graded with that notice. One equipment visited twice (one
  // note, one without), one with no visit in the range — the neutral «بدون ثبت در این بازه» tag is graded
  // on the bare route.
  const dashboardVisit = {
    equipmentId: 'e1',
    equipmentName: 'اکسترودر نمونه',
    performedById: '1',
    performedByName: 'کاربر نمونه',
  };
  await page.route(
    (url) => url.pathname === '/api/qc-executions/dashboard',
    (route) =>
      route.fulfill({
        json: {
          from: '2026-09-23T08:50:00.000Z',
          to: '2026-09-24T08:50:00.000Z',
          preset: 'previous-day',
          shifts: [
            { date: '1405/07/01', name: 'صبح' },
            { date: '1405/07/01', name: 'شب' },
          ],
          separateShifts: true,
          endsNow: false,
          summary: {
            equipmentWithVisitsCount: 1,
            visitCount: 2,
            activityCount: 3,
            inspectorCount: 1,
          },
          equipment: [
            {
              equipmentId: 'e1',
              equipmentName: 'اکسترودر نمونه',
              retired: false,
              visitCount: 2,
              activityCount: 3,
              lastVisitAt: '2026-09-24T08:50:00.000Z',
              lastInspectorName: 'کاربر نمونه',
              minutesSinceLastVisit: 0,
              averageIntervalMinutes: 200,
              maxIntervalMinutes: 200,
              activities: [
                {
                  activityId: 'q1',
                  activityName: 'بازرسی ابعادی',
                  count: 2,
                  lastPerformedAt: '2026-09-24T08:50:00.000Z',
                  averageIntervalMinutes: 200,
                  maxIntervalMinutes: 200,
                },
              ],
            },
            {
              equipmentId: 'e3',
              equipmentName: 'بریدر نمونه',
              retired: false,
              visitCount: 0,
              activityCount: 0,
              lastVisitAt: null,
              lastInspectorName: null,
              minutesSinceLastVisit: null,
              averageIntervalMinutes: null,
              maxIntervalMinutes: null,
              activities: [],
            },
          ],
          inspectors: [
            {
              performedById: '1',
              performedByName: 'کاربر نمونه',
              equipmentCount: 1,
              visitCount: 2,
              activityCount: 3,
              firstVisitAt: '2026-09-24T05:30:00.000Z',
              lastVisitAt: '2026-09-24T08:50:00.000Z',
            },
          ],
          visits: [
            {
              ...dashboardVisit,
              visitId: 's2',
              performedAt: '2026-09-24T08:50:00.000Z',
              trackingNumber: 'TR-101',
              minutesSincePreviousVisit: 200,
              minutesSinceInspectorsPreviousVisit: 200,
              executions: [
                {
                  executionId: 'x2',
                  activityId: 'q1',
                  activityName: 'بازرسی ابعادی',
                  notes: 'خراش جزئی روی سطح',
                },
                { executionId: 'x3', activityId: 'q2', activityName: 'بازرسی ظاهری', notes: null },
              ],
            },
            {
              ...dashboardVisit,
              visitId: 's1',
              performedAt: '2026-09-24T05:30:00.000Z',
              trackingNumber: 'TR-100',
              minutesSincePreviousVisit: null,
              minutesSinceInspectorsPreviousVisit: null,
              executions: [
                { executionId: 'x1', activityId: 'q1', activityName: 'بازرسی ابعادی', notes: null },
              ],
            },
          ],
          issues: [
            {
              ...dashboardVisit,
              executionId: 'x2',
              activityId: 'q1',
              activityName: 'بازرسی ابعادی',
              performedAt: '2026-09-24T08:50:00.000Z',
              trackingNumber: 'TR-101',
              notes: `خراش جزئی روی سطح\nکد خطا: ${'E7'.repeat(40)}`,
            },
            {
              ...dashboardVisit,
              executionId: 'x3',
              activityId: 'q2',
              activityName: 'بازرسی ظاهری',
              performedAt: '2026-09-24T05:30:00.000Z',
              trackingNumber: 'TR-100',
              notes: 'چاپ کمرنگ',
            },
          ],
        },
      }),
  );
}

/**
 * The maintenance pages (issue #69). The stubs cover every PM status pill — on time, late, missed,
 * overdue, due and upcoming — and a retired piece of equipment, so each tone and marker is graded
 * in both schemes. Counts are two characters or more so axe grades their contrast rather than
 * skipping them as too short.
 */
async function stubMaintenance(page: Page): Promise<void> {
  await page.route('**/api/equipment', (route) =>
    route.fulfill({
      json: [
        // Folders on the /pm-plans board with and without a plan, and a retired one in the archive.
        { id: 'e1', name: 'اکسترودر نمونه', retired: false, activePlanItemCount: 12 },
        { id: 'e3', name: 'دستگاه بدون برنامه', retired: false, activePlanItemCount: 0 },
        { id: 'e2', name: 'دستگاه کنار گذاشته', retired: true, activePlanItemCount: 0 },
      ],
    }),
  );
  // Each folder answers as itself: e1 with a plan, e3 with none (the empty plan and its «افزودن
  // فعالیت», and the empty «فعالیت‌های غیرفعال» note), e2 retired (the read-only plan and its note).
  // e1 and e2 carry deactivated rows, so the «فعالیت‌های غیرفعال» table is graded (issue #91) —
  // once its tab is open: every folder opens on its history (issue #157), see `folderTabs` below.
  // Both specialties, so the plan is drawn as two specialty groups (issue #108).
  const planItems = [
    {
      id: 'p1',
      activityId: 'a1',
      activityName: 'تعویض روغن',
      activitySpecialty: 'mechanical',
      intervalDays: 30,
      firstDueDate: '2026-09-23',
      nextDueDate: '2026-10-23',
    },
    {
      id: 'p3',
      activityId: 'a2',
      activityName: 'بررسی تابلو برق',
      activitySpecialty: 'electrical',
      intervalDays: 7,
      firstDueDate: '2026-09-23',
      nextDueDate: '2026-10-28',
    },
  ];
  const inactivePlanItems = [
    {
      id: 'p0',
      activityId: 'a2',
      activityName: 'بررسی تابلو برق',
      activitySpecialty: 'electrical',
      intervalDays: 7,
      firstDueDate: '2026-09-01',
      deactivatedAt: '2026-09-20T06:30:00.000Z',
    },
    {
      id: 'p9',
      activityId: 'a1',
      activityName: 'تعویض روغن',
      activitySpecialty: 'mechanical',
      intervalDays: 15,
      firstDueDate: '2026-08-01',
      deactivatedAt: '2026-09-22T21:00:00.000Z',
    },
  ];
  const folders: Record<string, object> = {
    e1: { id: 'e1', name: 'اکسترودر نمونه', retired: false, planItems, inactivePlanItems },
    e2: { id: 'e2', name: 'دستگاه کنار گذاشته', retired: true, planItems, inactivePlanItems },
    e3: {
      id: 'e3',
      name: 'دستگاه بدون برنامه',
      retired: false,
      planItems: [],
      inactivePlanItems: [],
    },
  };
  await page.route('**/api/equipment/*', (route) =>
    route.fulfill({
      json:
        folders[new URL(route.request().url()).pathname.split('/').pop() ?? ''] ?? folders['e1'],
    }),
  );
  // The history is a POST (issue #209), answered the same whatever time it asks for. It holds a
  // missed due date too, so its row (stripe, «انجام نشده», «-» cells) is graded.
  await page.route(
    (url) => /^\/api\/equipment\/[^/]+\/maintenance-history\/search$/.test(url.pathname),
    (route) =>
      route.fulfill({
        json: [
          {
            kind: 'missed',
            id: null,
            planItemId: 'p3',
            activityName: 'بررسی تابلو برق',
            dueDate: '2026-10-21',
            performedAt: null,
            performedBy: null,
            status: 'missed',
            notes: null,
            daysLate: null,
            activitySpecialty: 'electrical',
            operatingHours: null,
          },
          {
            kind: 'executed',
            id: 'x2',
            activityName: 'تعویض روغن',
            dueDate: '2026-10-23',
            performedAt: '2026-10-25T07:00:00.000Z',
            performedBy: 'کاربر نمونه',
            status: 'late',
            notes: null,
            daysLate: 2,
            activitySpecialty: 'mechanical',
            operatingHours: 1250.5,
          },
          {
            kind: 'executed',
            id: 'x1',
            activityName: 'تعویض روغن',
            dueDate: '2026-09-23',
            performedAt: '2026-09-23T07:00:00.000Z',
            performedBy: 'کاربر نمونه',
            status: 'on_time',
            notes: 'فیلتر روغن هم تعویض شد',
            daysLate: null,
            activitySpecialty: 'mechanical',
            operatingHours: null,
          },
        ],
      }),
  );
  await page.route('**/api/maintenance-activities', (route) =>
    route.fulfill({
      json: [
        { id: 'a1', name: 'تعویض روغن', specialty: 'mechanical' },
        { id: 'a2', name: 'بررسی تابلو برق', specialty: 'electrical' },
        { id: 'a3', name: 'روانکاری', specialty: null },
      ],
    }),
  );
  // Asked on every page for the System Admin (issue #108); empty, so no route is covered by the
  // assignment dialog — it is graded on its own, below, with `stubUnassignedSpecialties`.
  await page.route('**/api/maintenance-activities/unassigned-specialties', (route) =>
    route.fulfill({ json: [] }),
  );
  const task = {
    equipmentId: 'e1',
    equipmentName: 'اکسترودر نمونه',
    activityId: 'a1',
  };
  await page.route('**/api/pm-schedule/daily', (route) =>
    route.fulfill({
      json: [
        // Every specialty group of one equipment, and a second equipment (issue #108).
        {
          ...task,
          planItemId: 'p1',
          activityName: 'تعویض روغن',
          activitySpecialty: 'mechanical',
          dueDate: '2026-10-23',
          status: 'due',
          daysOverdue: 0,
        },
        {
          ...task,
          planItemId: 'p2',
          activityName: 'بررسی تابلو برق',
          activitySpecialty: 'electrical',
          dueDate: '2026-10-11',
          status: 'overdue',
          daysOverdue: 12,
        },
        {
          ...task,
          planItemId: 'p4',
          activityName: 'روانکاری',
          activitySpecialty: null,
          dueDate: '2026-10-20',
          status: 'overdue',
          daysOverdue: 3,
        },
        {
          equipmentId: 'e3',
          equipmentName: 'دستگاه بدون برنامه',
          activityId: 'a1',
          planItemId: 'p5',
          activityName: 'تعویض روغن',
          activitySpecialty: 'mechanical',
          dueDate: '2026-10-23',
          status: 'due',
          daysOverdue: 0,
        },
      ],
    }),
  );
  await page.route('**/api/pm-schedule/filter-options', (route) =>
    route.fulfill({
      json: {
        equipment: [
          { id: 'e1', name: 'اکسترودر نمونه', retired: false },
          { id: 'e2', name: 'اکسترودر قدیمی', retired: true },
        ],
        activities: [{ id: 'a1', name: 'تعویض روغن' }],
        performers: [{ id: 'u1', name: 'کاربر نمونه' }],
      },
    }),
  );
  // Both schedule reads carry their range as query parameters, which a glob would have to match
  // too, so these match the path alone. Every status, from the first day of the asked range on —
  // five on one day, so the calendar's «+N مورد دیگر» is graded — whatever month is shown.
  await page.route(
    (url) =>
      url.pathname === '/api/pm-schedule/overview' || url.pathname === '/api/pm-schedule/calendar',
    (route) => {
      const from = new URL(route.request().url()).searchParams.get('from') ?? '2026-10-23';
      route.fulfill({ json: pmOccurrencesFrom(from) });
    },
  );
}

/**
 * `GET /pm-dashboard` (issue #89) carries `periodDays` and maybe `equipmentId`, so it is matched by
 * path. Every card and panel holds data — every follow-up status, a late average with a decimal, a
 * trend with a gap — so each tone, the chart, the donut and both tables are graded; counts are two
 * characters or more so axe grades their contrast.
 *
 * `rows` repeats the one row of «بیشترین عقب افتادگی» and of «برنامه هفت روز آینده»; above 1 each
 * copy carries its number in its ids and names, and above 10 both tables draw a paginator (issue #159).
 */
async function stubPmDashboard(page: Page, rows = 1): Promise<void> {
  const numbered = (value: string, n: number): string => (rows > 1 ? `${value} ${n}` : value);
  const copies = Array.from({ length: rows }, (_, index) => index + 1);
  const trendPoint = (
    from: string,
    to: string,
    adherence: number | null,
    completion: number | null,
  ) => ({
    from,
    to,
    considered: adherence === null ? 0 : 12,
    onTime: 8,
    late: 3,
    adherencePercent: adherence,
    completionPercent: completion,
  });
  const occurrence = (planItemId: string, status: string, dueDate: string, extra: object = {}) => ({
    equipmentId: 'e1',
    equipmentName: 'اکسترودر نمونه',
    equipmentRetired: false,
    planItemId,
    activityId: 'a1',
    activityName: 'تعویض روغن',
    dueDate,
    status,
    daysOverdue: 0,
    daysLate: null,
    missedOn: null,
    performedAt: null,
    performedByName: null,
    notes: null,
    doneToday: false,
    recordable: false,
    ...extra,
  });
  await page.route(
    (url) => url.pathname === '/api/pm-dashboard',
    (route) =>
      route.fulfill({
        json: {
          today: '2026-10-23',
          generatedAt: '2026-10-23T06:30:00.000Z',
          periodDays: 30,
          periodFrom: '2026-09-24',
          periodTo: '2026-10-23',
          current: { dueToday: 12, overdue: 14, doneToday: 10 },
          missedCount: 11,
          performance: {
            considered: 40,
            onTime: 28,
            late: 10,
            notDone: 12,
            adherencePercent: 70,
            completionPercent: 95,
            averageDaysLate: 3.5,
          },
          trend: {
            daily: [
              trendPoint('2026-10-20', '2026-10-20', 50, 100),
              trendPoint('2026-10-21', '2026-10-21', null, null),
              trendPoint('2026-10-22', '2026-10-22', 75, 75),
            ],
            weekly: [
              trendPoint('2026-09-24', '2026-09-29', 60, 80),
              trendPoint('2026-09-30', '2026-10-06', 70, 90),
              trendPoint('2026-10-07', '2026-10-13', 55, 85),
              trendPoint('2026-10-14', '2026-10-22', 80, 100),
            ],
          },
          coverage: {
            activeEquipment: 20,
            withPlan: 15,
            withoutPlan: 5,
            coveragePercent: 75,
            equipmentWithoutPlan: [{ id: 'e3', name: 'دستگاه بدون برنامه' }],
          },
          mostOverdueEquipment: copies.map((n) => ({
            equipmentId: rows > 1 ? `e1-${n}` : 'e1',
            equipmentName: numbered('اکسترودر نمونه', n),
            overdueCount: 12,
            totalDaysOverdue: 40,
          })),
          upcoming: copies.map((n) => ({
            equipmentId: rows > 1 ? `e1-${n}` : 'e1',
            equipmentName: numbered('اکسترودر نمونه', n),
            planItemId: rows > 1 ? `p1-${n}` : 'p1',
            activityName: numbered('تعویض روغن', n),
            dueDate: '2026-10-25',
          })),
          occurrences: [
            occurrence('p1', 'due', '2026-10-23', { recordable: true }),
            occurrence('p2', 'overdue', '2026-10-11', { daysOverdue: 12, recordable: true }),
            occurrence('p3', 'late', '2026-10-01', {
              daysLate: 22,
              performedAt: '2026-10-23T05:00:00.000Z',
              performedByName: 'کاربر نمونه',
              doneToday: true,
            }),
            occurrence('p4', 'on_time', '2026-10-02', {
              performedAt: '2026-10-02T05:00:00.000Z',
              performedByName: 'کاربر نمونه',
            }),
            occurrence('p5', 'missed', '2026-09-20', { missedOn: '2026-10-20' }),
            occurrence('p6', 'upcoming', '2026-10-25'),
          ],
        },
      }),
  );
}

/** The ISO date `days` after an ISO date, through local calendar fields as the app does. */
function isoDaysAfter(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1, day + days);
  return [
    String(date.getFullYear()),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function pmOccurrencesFrom(from: string) {
  const occurrence = (offset: number, status: string, activityName = 'تعویض روغن') => {
    const dueDate = isoDaysAfter(from, offset);
    const performed = status === 'on_time' || status === 'late';
    return {
      equipmentId: 'e1',
      equipmentName: 'اکسترودر نمونه',
      equipmentRetired: false,
      planItemId: `p-${offset}-${activityName}`,
      activityId: 'a1',
      activityName,
      dueDate,
      calendarDate: status === 'late' ? isoDaysAfter(dueDate, 2) : dueDate,
      status,
      performedAt: performed ? `${dueDate}T07:00:00.000Z` : null,
      performedById: performed ? 'u1' : null,
      performedBy: performed ? 'کاربر نمونه' : null,
      daysLate: status === 'late' ? 2 : null,
      notes: performed ? 'فیلتر روغن هم تعویض شد' : null,
    };
  };
  return [
    occurrence(0, 'on_time'),
    occurrence(3, 'late'),
    occurrence(7, 'missed'),
    occurrence(9, 'overdue'),
    occurrence(12, 'due'),
    ...['تعویض روغن', 'بررسی تابلو برق', 'روانکاری', 'تمیزکاری', 'بازدید ایمنی'].map((name) =>
      occurrence(15, 'upcoming', name),
    ),
  ];
}

/**
 * Opens an equipment folder's tab (issue #157) — a folder opens on its history, and a closed tab's
 * section is not in the page — and waits for the section it holds, named like the tab.
 */
async function openFolderTab(page: Page, name: string): Promise<void> {
  await page.getByRole('tab', { name, exact: true }).click();
  await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
}

/** A folder's plan section has loaded once its «افزودن فعالیت» is on screen, in its own tab. */
async function waitForPmPlanSection(page: Page): Promise<void> {
  await openFolderTab(page, 'برنامه PM');
  await expect(
    page
      .getByRole('region', { name: 'برنامه PM', exact: true })
      .getByRole('button', { name: 'افزودن فعالیت', exact: true }),
  ).toBeVisible();
}

for (const route of authenticatedRoutes) {
  for (const colourScheme of colourSchemes) {
    test(`${route} has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, route, colourScheme);
    });
  }
}

/**
 * The dashboard's per-product panel only mounts once a product is chosen, so no `goto` reaches it.
 * It is graded here because it is where the dashboard's review happens: the seeded user is a System
 * Admin, so each card carries its approval status and reviewer, «تایید» and «عدم تایید» while
 * pending, and a pencil per line (the two approval filter buttons sit in the band above, graded on
 * the bare route). The lines cover both weight-difference pills — one below its standard, one
 * above — and one line on its standard, whose cell is empty. The stub holds one pending and one
 * rejected daily BOM, so both the review buttons and a two-line management note are graded, and the
 * desktop audit opens one line's inline weight editor first, so its input (named only by
 * `aria-label`) and «ذخیره» are graded too.
 *
 * Two things keep axe from quietly skipping those cells, which it reports as *incomplete* rather
 * than as a violation — so the run would stay green over unreadable text:
 * - **The lines table is scrolled into view before grading.** The panel opens below the fold, inside
 *   the shell's own scroll container, where axe cannot determine a background ("partially obscured")
 *   and grades nothing.
 * - **Every tinted or outlined stub value is more than one character** (`۱٫۵`, `۲٫۵`). axe skips text it deems
 *   too short to be real content, and a lone digit qualifies.
 */
for (const colourScheme of colourSchemes) {
  test(`/boms/dashboard with a product's daily BOMs open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/boms/dashboard', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'محصول نمونه', exact: true }).click();
      const lines = opened.getByRole('table', { name: 'اجزا و مواد اولیه' }).first();
      await expect(lines).toBeVisible();
      await opened
        .getByRole('button', { name: 'ویرایش وزن مواد اولیه مادهٔ اولیهٔ نمونه جز مغزی نمونه' })
        .first()
        .click();
      await expect(
        opened.getByLabel('وزن مواد اولیه مادهٔ اولیهٔ نمونه جز مغزی نمونه', { exact: true }),
      ).toBeVisible();
      await lines.scrollIntoViewIfNeeded();
    });
  });
}

/**
 * The rejection dialog a pending card's «عدم تایید» opens is reachable only by a click, so no `goto`
 * grades it — and its locators are the acceptance suite's (the «دلیل عدم تایید» field and the submit
 * named «عدم تایید»). It is graded in its error state: submitted empty, so the required field's
 * error is on screen and its contrast is graded too — a state no other audit reaches.
 */
for (const colourScheme of colourSchemes) {
  test(`/boms/dashboard's rejection dialog, with its reason missing, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/boms/dashboard', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'محصول نمونه', exact: true }).click();
      await opened.getByRole('button', { name: 'عدم تایید', exact: true }).first().click();
      const dialog = opened.getByRole('dialog');
      await expect(dialog.getByRole('textbox', { name: 'دلیل عدم تایید' })).toBeVisible();
      await dialog.getByRole('button', { name: 'عدم تایید', exact: true }).click();
      await expect(dialog.getByText('دلیل عدم تایید را وارد کنید.')).toBeVisible();
    });
  });
}

/**
 * The reason dialog a card's inline weight «ذخیره» opens (issue #73) is reachable only by clicks. It
 * is graded in its refused state: «ثبت» with no reason, answered by the stubbed
 * `edit-reason-required`, so the field's error is on screen and its contrast graded too.
 */
for (const colourScheme of colourSchemes) {
  test(`/boms/dashboard's edit-reason dialog, with its reason refused, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await page.route('**/api/boms/*', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({
            status: 400,
            contentType: 'application/problem+json',
            json: {
              type: 'https://my-api-doc.dev/problems/edit-reason-required',
              title: 'Edit Reason Required',
              status: 400,
            },
          })
        : route.fallback(),
    );
    await auditRoute(page, '/boms/dashboard', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'محصول نمونه', exact: true }).click();
      await opened
        .getByRole('button', { name: 'ویرایش وزن مواد اولیه مادهٔ اولیهٔ نمونه جز مغزی نمونه' })
        .first()
        .click();
      await opened.getByRole('button', { name: 'ذخیره', exact: true }).click();
      const dialog = opened.getByRole('dialog');
      await expect(dialog.getByRole('textbox', { name: 'دلیل ویرایش' })).toBeVisible();
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByText('نوشتن دلیل ویرایش لازم است')).toBeVisible();
    });
  });
}

/** `/pm-plans` with the archive of retired equipment open, so its folders are graded (issue #92). */
for (const colourScheme of colourSchemes) {
  test(`/pm-plans with the archive open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-plans', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'تجهیزات کنار گذاشته شده', exact: true }).click();
      await expect(
        opened.getByRole('link', { name: 'دستگاه کنار گذاشته', exact: true }),
      ).toBeVisible();
    });
  });
}

/** A folder with a plan, its row menu open: «ویرایش» and «غیرفعال‌سازی» graded over the plan (issues
 * #92, #91). */
for (const colourScheme of colourSchemes) {
  test(`/pm-plans/e1 with a row menu open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-plans/e1', colourScheme, async (opened) => {
      await waitForPmPlanSection(opened);
      await opened
        .getByRole('button', { name: 'عملیات بیشتر برای تعویض روغن', exact: true })
        .click();
      await expect(opened.getByRole('menuitem', { name: 'ویرایش', exact: true })).toBeVisible();
    });
  });
}

/** A search on `/pm-plans` that finds only retired equipment opens the archive (issue #112). */
for (const colourScheme of colourSchemes) {
  test(`/pm-plans searched for retired equipment has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-plans', colourScheme, async (opened) => {
      await opened.getByRole('searchbox', { name: 'جستجوی تجهیز' }).fill('کنار');
      await expect(
        opened.getByRole('link', { name: 'دستگاه کنار گذاشته', exact: true }),
      ).toBeVisible();
    });
  });
}

/** A row's deactivation confirmation (issue #91), opened from its menu's «غیرفعال‌سازی». */
for (const colourScheme of colourSchemes) {
  test(`/pm-plans/e1's deactivation confirmation has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-plans/e1', colourScheme, async (opened) => {
      await waitForPmPlanSection(opened);
      await opened
        .getByRole('button', { name: 'عملیات بیشتر برای تعویض روغن', exact: true })
        .click();
      await opened.getByRole('menuitem', { name: 'غیرفعال\u200cسازی', exact: true }).click();
      await expect(
        opened.getByRole('heading', { name: 'غیرفعال\u200cسازی فعالیت در برنامه', exact: true }),
      ).toBeVisible();
    });
  });
}

/**
 * The add-item dialog, submitted empty, so all three of its field errors — the activity picker, the
 * interval and the Jalali first due date — are on screen and graded.
 */
for (const colourScheme of colourSchemes) {
  test(`/pm-plans/e1's add-item dialog, submitted empty, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-plans/e1', colourScheme, async (opened) => {
      await waitForPmPlanSection(opened);
      await opened.getByRole('button', { name: 'افزودن فعالیت', exact: true }).click();
      const dialog = opened.getByRole('dialog', { name: 'افزودن فعالیت به برنامه' });
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByText('اولین موعد را انتخاب کنید.')).toBeVisible();
    });
  });
}

/** A history row's details dialog (issue #76), from the row whose stub carries notes. */
for (const colourScheme of colourSchemes) {
  test(`/pm-plans/e1's history details dialog has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-plans/e1', colourScheme, async (opened) => {
      await opened
        .getByRole('button', { name: 'جزئیات تعویض روغن ۱۴۰۵/۰۷/۰۱', exact: true })
        .click();
      const dialog = opened.getByRole('dialog', { name: 'جزئیات انجام PM' });
      await expect(dialog.getByText('فیلتر روغن هم تعویض شد')).toBeVisible();
    });
  });
}

/** `/qc-activities`' define dialog submitted with no title — its field error (issue #119). */
for (const colourScheme of colourSchemes) {
  test(`/qc-activities's define dialog refusing a blank title has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/qc-activities', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'تعریف فعالیت QC', exact: true }).click();
      const dialog = opened.getByRole('dialog');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.locator('mat-error')).toBeVisible();
    });
  });
}

/** A QC record's details, opened by its row — with the System Admin's «حذف سابقه» (issue #119). */
for (const colourScheme of colourSchemes) {
  test(`/qc-equipment/e1's record details dialog has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/qc-equipment/e1', colourScheme, async (opened) => {
      await opened
        .getByRole('button', { name: 'جزئیات بازرسی ابعادی ۱۴۰۵/۰۷/۰۲ ۱۲:۲۰', exact: true })
        .click();
      const dialog = opened.getByRole('dialog', { name: 'جزئیات سابقه QC' });
      await expect(dialog.getByText('خراش جزئی روی سطح')).toBeVisible();
    });
  });
}

/**
 * The inspection monitoring dashboard (issue #145): an equipment's details (figures, per-activity
 * table and visit timeline), the inspectors tab with its visit-time distribution, and a visit's
 * details opened from a mark on it.
 */
for (const colourScheme of colourSchemes) {
  test(`/qc-executions' equipment details dialog has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/qc-executions', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'جزئیات اکسترودر نمونه', exact: true }).click();
      const dialog = opened.getByRole('dialog', { name: 'اکسترودر نمونه' });
      await expect(dialog.getByText('خراش جزئی روی سطح')).toBeVisible();
    });
  });

  test(`/qc-executions' inspectors tab and a visit from its timeline have no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/qc-executions', colourScheme, async (opened) => {
      await opened.getByRole('tab', { name: 'پایش بازرسین', exact: true }).click();
      await opened
        .getByRole('button', { name: 'کاربر نمونه، اکسترودر نمونه، ۱۴۰۵/۰۷/۰۲ ۱۲:۲۰', exact: true })
        .click();
      const dialog = opened.getByRole('dialog', { name: 'جزئیات بازدید' });
      await expect(dialog.getByText('خراش جزئی روی سطح')).toBeVisible();
    });
  });
}

/** The dashboard's «ایرادهای گزارش‌شده» tab, with what `text` says on screen. */
async function openReportedIssues(page: Page, text: string): Promise<void> {
  await page.getByRole('tab', { name: 'ایرادهای گزارش‌شده', exact: true }).click();
  await expect(page.getByText(text)).toBeVisible();
}

/** The last 24 hours, as without a shift program, with nothing recorded; registered after `seedAuthenticatedPage`, so it wins. */
async function stubDashboardWithoutIssues(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/qc-executions/dashboard',
    (route) =>
      route.fulfill({
        json: {
          from: '2026-09-23T08:50:00.000Z',
          to: '2026-09-24T08:50:00.000Z',
          preset: null,
          shifts: null,
          separateShifts: false,
          endsNow: true,
          summary: {
            equipmentWithVisitsCount: 0,
            visitCount: 0,
            activityCount: 0,
            inspectorCount: 0,
          },
          equipment: [],
          inspectors: [],
          visits: [],
          issues: [],
        },
      }),
  );
}

for (const colourScheme of colourSchemes) {
  test(`/qc-executions' reported issues tab has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/qc-executions', colourScheme, (opened) =>
      openReportedIssues(opened, 'چاپ کمرنگ'),
    );
  });

  test(`/qc-executions' reported issues tab without any has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubDashboardWithoutIssues(page);
    await auditRoute(page, '/qc-executions', colourScheme, (opened) =>
      openReportedIssues(opened, 'در این بازه ایرادی گزارش نشده است.'),
    );
  });
}

/**
 * «اسکن QR تجهیز» (issue #119). The audit's Chromium has no camera to give, so the dialog lands on
 * its camera message — the state a visitor without one sees, graded with its «اسکن دوباره».
 */
/**
 * Opens an equipment's panel on `/qc-inspection` by its title and waits for its table — the list
 * opens closed, and a closed panel draws no table to grade.
 */
async function openQcEquipment(page: Page, name: string): Promise<void> {
  const panel = page
    .locator('mat-expansion-panel')
    .filter({ has: page.locator('.qc-equipment__title', { hasText: name }) });
  await panel.locator('mat-expansion-panel-header').click();
  await expect(panel.locator('table')).toBeVisible();
}

/** The in-production inspection list with an equipment open: its card header and table graded. */
for (const colourScheme of colourSchemes) {
  test(`/qc-inspection with an equipment open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/qc-inspection', colourScheme, (opened) =>
      openQcEquipment(opened, 'اکسترودر نمونه'),
    );
  });
}

for (const colourScheme of colourSchemes) {
  test(`/qc-inspection's scan dialog without a camera has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/qc-inspection', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'اسکن QR تجهیز', exact: true }).click();
      const dialog = opened.getByRole('dialog');
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });
}

/**
 * A camera that shows `text` as a QR code. Recording starts from a scan only, and the audit's
 * Chromium has no camera, so this replaces `navigator.mediaDevices.getUserMedia` (before any page
 * script) with a stream of a canvas painting the code — large, quiet zone, black on white — which
 * the app's real ZXing reader then decodes. The product carries no hook for it.
 */
async function fakeCameraShowing(page: Page, text: string): Promise<void> {
  const matrix = QRCodeEncoder.encode(text, QRCodeDecoderErrorCorrectionLevel.M).getMatrix();
  const modules = Array.from({ length: matrix.getHeight() }, (_, y) =>
    Array.from({ length: matrix.getWidth() }, (__, x) => matrix.get(x, y) === 1),
  );
  await page.addInitScript((dark: boolean[][]) => {
    const scale = 8;
    const quietZone = 4;
    const stream = (): MediaStream => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = (dark.length + 2 * quietZone) * scale;
      const context = canvas.getContext('2d');
      const paint = () => {
        if (context === null) {
          return;
        }
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = '#000';
        dark.forEach((row, y) =>
          row.forEach((on, x) => {
            if (on) {
              context.fillRect((x + quietZone) * scale, (y + quietZone) * scale, scale, scale);
            }
          }),
        );
      };
      paint();
      // A still canvas yields few frames; repainting keeps the stream (and the video) alive.
      setInterval(paint, 100);
      return canvas.captureStream(10);
    };
    if (navigator.mediaDevices === undefined) {
      Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true });
    }
    navigator.mediaDevices.getUserMedia = () => Promise.resolve(stream());
  }, modules);
}

/**
 * Any id the `qc-inspections/*` stub does not know reads as «اکسترودر نمونه»; this one is a UUID,
 * since the scan refuses anything else as «QR نامعتبر است».
 */
const SCANNED_EQUIPMENT_ID = '7f3c2a10-5b4e-4d6a-9c1f-2e8b7a6d5c40';

/** An equipment name long enough to wrap on a phone's `/qc-inspection` card. */
const LONG_QC_EQUIPMENT_NAME = 'اکسترودر خط تولید کابل‌های فشار متوسط شمارهٔ سه با روکش دوگانه';

/** «اسکن QR تجهیز» on `/qc-inspection` with the fake camera showing «اکسترودر نمونه»'s code. */
async function scanIntoRecordingDialog(opened: Page) {
  await opened.getByRole('button', { name: 'اسکن QR تجهیز', exact: true }).click();
  const dialog = opened.getByRole('dialog', { name: 'اکسترودر نمونه', exact: true });
  await expect(dialog.getByRole('button', { name: 'پایان', exact: true })).toBeVisible();
  return dialog;
}

/**
 * The recording dialog a scan opens (issues #119, #132): «ثبت انجام» pressed with nothing ticked —
 * its "choose one" alert.
 */
for (const colourScheme of colourSchemes) {
  test(`/qc-inspection's recording dialog saying to choose an activity has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await fakeCameraShowing(page, equipmentQrPayload(SCANNED_EQUIPMENT_ID));
    await auditRoute(page, '/qc-inspection', colourScheme, async (opened) => {
      const dialog = await scanIntoRecordingDialog(opened);
      await dialog.getByRole('button', { name: 'ثبت انجام', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });
}

/** Chooses an activity's result in the recording dialog. */
async function chooseQcResult(dialog: Locator, activity: string, result: string): Promise<void> {
  await dialog
    .getByRole('radiogroup', { name: activity, exact: true })
    .getByRole('radio', { name: result, exact: true })
    .click();
}

/** The recording dialog with an issue chosen, which brings out its notes field. */
async function chooseIssueInRecordingDialog(opened: Page): Promise<void> {
  const dialog = await scanIntoRecordingDialog(opened);
  await chooseQcResult(dialog, 'بازرسی ابعادی', 'ایراد داشت');
  await expect(
    dialog.getByRole('textbox', { name: 'توضیحات بازرسی ابعادی', exact: true }),
  ).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  test(`/qc-inspection's recording dialog with an issue chosen has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await fakeCameraShowing(page, equipmentQrPayload(SCANNED_EQUIPMENT_ID));
    await auditRoute(page, '/qc-inspection', colourScheme, chooseIssueInRecordingDialog);
  });

  test(`/qc-inspection's recording dialog refusing an undescribed issue has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await fakeCameraShowing(page, equipmentQrPayload(SCANNED_EQUIPMENT_ID));
    await auditRoute(page, '/qc-inspection', colourScheme, async (opened) => {
      await chooseIssueInRecordingDialog(opened);
      const dialog = opened.getByRole('dialog');
      await dialog.getByRole('button', { name: 'ثبت انجام', exact: true }).click();
      await expect(dialog.getByText('برای ایراد، توضیحات لازم است.')).toBeVisible();
    });
  });
}

/**
 * The submission dialog (issue #132), stacked over the recording dialog and answered: one activity
 * recorded, one refused with its reason, «بستن» and «ارسال دوباره». A test-local stub answers the
 * submission.
 */
for (const colourScheme of colourSchemes) {
  test(`/qc-inspection's submission dialog with its answer has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await fakeCameraShowing(page, equipmentQrPayload(SCANNED_EQUIPMENT_ID));
    await page.route('**/api/qc-equipment/*/executions', (route) =>
      route.fulfill({
        json: {
          results: [
            {
              activityId: 'q1',
              activityName: 'بازرسی ابعادی',
              outcome: 'recorded',
              executionId: 'x9',
              problemType: null,
            },
            {
              activityId: 'q2',
              activityName: 'بازرسی ظاهری',
              outcome: 'refused',
              executionId: null,
              problemType: 'qc-activity-not-assigned',
            },
          ],
        },
      }),
    );
    await auditRoute(page, '/qc-inspection', colourScheme, async (opened) => {
      const recording = await scanIntoRecordingDialog(opened);
      await chooseQcResult(recording, 'بازرسی ابعادی', 'مشکلی نبود');
      await chooseQcResult(recording, 'بازرسی ظاهری', 'مشکلی نبود');
      await recording.getByRole('button', { name: 'ثبت انجام', exact: true }).click();
      // Stacked over the recording dialog, and named by the same equipment.
      const submission = opened
        .getByRole('dialog')
        .filter({ has: opened.getByRole('textbox', { name: 'شماره ردیابی' }) });
      await submission.getByRole('textbox', { name: 'شماره ردیابی' }).fill('TR-100');
      await submission.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(submission.getByRole('button', { name: 'بستن', exact: true })).toBeVisible();
    });
  });
}

/**
 * Opens one equipment of the daily list (issue #158), which starts closed: clicks its panel's header
 * and waits until its first table shows, so the audit grades the tables, not only the headers.
 */
async function openDailyEquipment(page: Page, name: string): Promise<void> {
  const panel = page
    .locator('mat-expansion-panel')
    .filter({ has: page.locator('.equipment-tasks__title', { hasText: name }) });
  await panel.locator('mat-expansion-panel-header').click();
  await expect(panel.locator('table').first()).toBeVisible();
}

/** The daily list with an equipment open, its tables graded. */
for (const colourScheme of colourSchemes) {
  test(`/pm-schedule/daily with an equipment open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-schedule/daily', colourScheme, (opened) =>
      openDailyEquipment(opened, 'اکسترودر نمونه'),
    );
  });
}

/**
 * The daily list's scanned equipment (issue #161): the seeded `pm-schedule/daily` stub names
 * «اکسترودر نمونه» by `e1`, and a scan only takes a UUID, so the PM scan audits answer the list with
 * that equipment under `SCANNED_EQUIPMENT_ID` — one row overdue, one due today.
 */
async function stubDailyOfScannedEquipment(page: Page): Promise<void> {
  const task = {
    equipmentId: SCANNED_EQUIPMENT_ID,
    equipmentName: 'اکسترودر نمونه',
    activitySpecialty: 'mechanical',
  };
  // After the seeded stub, so this one answers: Playwright consults routes newest first.
  await page.route('**/api/pm-schedule/daily', (route) =>
    route.fulfill({
      json: [
        {
          ...task,
          planItemId: 'p1',
          activityId: 'a1',
          activityName: 'تعویض روغن',
          dueDate: '2026-10-23',
          status: 'due',
          daysOverdue: 0,
        },
        {
          ...task,
          planItemId: 'p2',
          activityId: 'a2',
          activityName: 'بررسی تابلو برق',
          dueDate: '2026-10-11',
          status: 'overdue',
          daysOverdue: 12,
        },
      ],
    }),
  );
}

/** «اسکن QR تجهیز» on `/pm-schedule/daily` with the fake camera showing «اکسترودر نمونه»'s code. */
async function scanIntoPmRecordingDialog(opened: Page) {
  await opened.getByRole('button', { name: 'اسکن QR تجهیز', exact: true }).click();
  const dialog = opened.getByRole('dialog', { name: 'اکسترودر نمونه', exact: true });
  await expect(dialog.getByRole('button', { name: 'پایان', exact: true })).toBeVisible();
  return dialog;
}

/** The PM recording dialog with a row ticked and its operating hours refused on submit. */
async function tickInPmRecordingDialog(opened: Page): Promise<void> {
  const dialog = await scanIntoPmRecordingDialog(opened);
  await dialog.getByRole('checkbox', { name: 'تعویض روغن ۱۴۰۵/۰۸/۰۱', exact: true }).check();
  await dialog.getByRole('textbox', { name: 'ساعت کارکرد تعویض روغن', exact: true }).fill('دوازده');
  await dialog.getByRole('button', { name: 'ثبت انجام', exact: true }).click();
  await expect(dialog.locator('mat-error')).toBeVisible();
}

/**
 * A scan of an equipment with nothing due opens no recording dialog: the page says so under its
 * header. The seeded daily stub has no row for `SCANNED_EQUIPMENT_ID`.
 */
for (const colourScheme of colourSchemes) {
  test(`/pm-schedule/daily saying a scanned equipment has nothing due has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await fakeCameraShowing(page, equipmentQrPayload(SCANNED_EQUIPMENT_ID));
    await auditRoute(page, '/pm-schedule/daily', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'اسکن QR تجهیز', exact: true }).click();
      await expect(
        opened.getByText('برای این تجهیز کار سررسیده یا عقب افتاده ای نیست', { exact: true }),
      ).toBeVisible();
      await expect(opened.getByRole('dialog')).toHaveCount(0);
    });
  });
}

/** The PM recording dialog a scan opens: «ثبت انجام» with nothing ticked — its alert. */
for (const colourScheme of colourSchemes) {
  test(`/pm-schedule/daily's recording dialog saying to choose a task has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubDailyOfScannedEquipment(page);
    await fakeCameraShowing(page, equipmentQrPayload(SCANNED_EQUIPMENT_ID));
    await auditRoute(page, '/pm-schedule/daily', colourScheme, async (opened) => {
      const dialog = await scanIntoPmRecordingDialog(opened);
      await dialog.getByRole('button', { name: 'ثبت انجام', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });
}

/** A ticked row's notes and operating hours, the hours refused on their field. */
for (const colourScheme of colourSchemes) {
  test(`/pm-schedule/daily's recording dialog refusing a row's operating hours has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubDailyOfScannedEquipment(page);
    await fakeCameraShowing(page, equipmentQrPayload(SCANNED_EQUIPMENT_ID));
    await auditRoute(page, '/pm-schedule/daily', colourScheme, tickInPmRecordingDialog);
  });
}

/**
 * The PM submission dialog, stacked over the recording dialog and answered: one row recorded, one
 * refused with its reason, «بستن». A test-local stub answers the group recording.
 */
for (const colourScheme of colourSchemes) {
  test(`/pm-schedule/daily's submission dialog with its answer has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubDailyOfScannedEquipment(page);
    await fakeCameraShowing(page, equipmentQrPayload(SCANNED_EQUIPMENT_ID));
    await page.route('**/api/equipment/*/pm-executions', (route) =>
      route.fulfill({
        json: {
          results: [
            {
              planItemId: 'p2',
              activityName: 'بررسی تابلو برق',
              outcome: 'refused',
              executionId: null,
              dueDate: null,
              problemType: 'pm-plan-item-deactivated',
            },
            {
              planItemId: 'p1',
              activityName: 'تعویض روغن',
              outcome: 'recorded',
              executionId: 'x9',
              dueDate: '2026-10-23',
              problemType: null,
            },
          ],
        },
      }),
    );
    await auditRoute(page, '/pm-schedule/daily', colourScheme, async (opened) => {
      const recording = await scanIntoPmRecordingDialog(opened);
      await recording.getByRole('checkbox', { name: 'تعویض روغن ۱۴۰۵/۰۸/۰۱', exact: true }).check();
      await recording
        .getByRole('checkbox', { name: 'بررسی تابلو برق ۱۴۰۵/۰۷/۱۹', exact: true })
        .check();
      await recording.getByRole('button', { name: 'ثبت انجام', exact: true }).click();
      const submission = opened.getByRole('dialog', { name: /^ثبت انجام کارهای PM/ });
      await expect(submission.getByRole('button', { name: 'بستن', exact: true })).toBeVisible();
    });
  });
}

/** The activity dialog's «تخصص» choice (issue #108), submitted with none chosen — its error. */
for (const colourScheme of colourSchemes) {
  test(`/maintenance-activities's add dialog refusing a missing specialty has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/maintenance-activities', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'افزودن فعالیت', exact: true }).click();
      const dialog = opened.getByRole('dialog');
      await expect(dialog.getByRole('radiogroup', { name: 'تخصص', exact: true })).toBeVisible();
      await dialog.getByRole('button', { name: 'ثبت فعالیت', exact: true }).click();
      await expect(dialog.locator('mat-error').first()).toBeVisible();
    });
  });
}

/**
 * Two activities from before specialties existed (issue #108): the System Admin's
 * «تعیین تخصص فعالیت های قبلی» opens over whatever page the session lands on. Registered after
 * `seedAuthenticatedPage`, so it wins over that function's empty answer.
 */
async function stubUnassignedSpecialties(page: Page): Promise<void> {
  await page.route('**/api/maintenance-activities/unassigned-specialties', (route) =>
    route.fulfill({
      json: [
        { id: 'a3', name: 'روانکاری' },
        { id: 'a4', name: 'بازدید تابلو اصلی' },
      ],
    }),
  );
}

/** The assignment dialog as it opens, and submitted with one choice missing — its alert and error. */
for (const colourScheme of colourSchemes) {
  test(`the specialty assignment dialog has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubUnassignedSpecialties(page);
    await auditRoute(page, '/', colourScheme, async (opened) => {
      const dialog = opened.getByRole('dialog');
      await expect(
        dialog.getByRole('heading', { name: 'تعیین تخصص فعالیت های قبلی', exact: true }),
      ).toBeVisible();
      await dialog
        .getByRole('radiogroup', { name: 'روانکاری', exact: true })
        .getByRole('radio', { name: 'مکانیک', exact: true })
        .click();
      await dialog.getByRole('button', { name: 'ثبت تخصص ها', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });
}

/**
 * `/pm-dashboard` with what clicks reveal (issue #89): a card pressed (the follow-up table narrowed,
 * its chip shown), «فاقد برنامه»'s list open, and «جدول روند» unfolded with a trend point chosen.
 */
async function openPmDashboardDetails(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^عقب افتاده/ }).click();
  const coverage = page.getByRole('region', { name: 'پوشش برنامه PM', exact: true });
  await coverage.getByRole('button', { name: /^فاقد برنامه/ }).click();
  await expect(coverage.getByRole('link', { name: 'دستگاه بدون برنامه' })).toBeVisible();
  const performance = page.getByRole('region', { name: 'عملکرد PM', exact: true });
  await performance.getByRole('button', { name: 'جدول روند' }).click();
  await performance
    .getByRole('button', { name: /^نمایش موعدهای/ })
    .first()
    .click();
}

/**
 * «درصد پایبندی»'s explanation shown from the keyboard (issue #112): the tooltip is graded. Reached
 * by a real Tab — Material shows a tooltip on keyboard focus, not on a programmatic `focus()`.
 */
async function explainPmAdherence(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'توضیح درصد پایبندی', exact: true }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  // Material's tooltip panel carries no `tooltip` role (the text reaches assistive tech as the
  // button's description), so it is found by its element.
  await expect(page.locator('mat-tooltip-component')).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  test(`/pm-dashboard with a figure's explanation shown has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-dashboard', colourScheme, explainPmAdherence);
  });
}

for (const colourScheme of colourSchemes) {
  test(`/pm-dashboard with a card, the coverage list and the trend table open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-dashboard', colourScheme, openPmDashboardDetails);
  });
}

/**
 * `/pm-schedule/overview` opens on its calendar (issue #90), which the bare route grades; these reach
 * its table view, a chip's details dialog and a busy day's full list. The stub puts five occurrences
 * on one day, so «+N مورد دیگر» is there to press.
 */
async function showPmScheduleTable(page: Page): Promise<void> {
  await page.getByRole('radio', { name: 'جدول PM', exact: true }).click();
  await expect(page.locator('tbody tr.mat-mdc-row').first()).toBeVisible();
}

async function openPmOccurrenceDetails(page: Page): Promise<void> {
  await page
    .getByRole('region', { name: 'تقویم PM', exact: true })
    // A late chip goes on to name its due date («… با تاخیر موعد ۱۴۰۵/۰۸/۰۱», issue #112).
    .getByRole('button', { name: /^اکسترودر نمونه · تعویض روغن با تاخیر/ })
    .first()
    .click();
  await expect(page.getByRole('dialog').locator('dl')).toBeVisible();
}

async function openPmBusyDay(page: Page): Promise<void> {
  await page
    .getByRole('region', { name: 'تقویم PM', exact: true })
    .getByRole('button', { name: /مورد دیگر$/ })
    .click();
  await expect(page.getByRole('dialog').getByRole('listitem').first()).toBeVisible();
}

/** «فیلترهای بیشتر» open, a filter of it set, so its selects and the active-filter chips are graded
 * (issue #112). */
async function filterPmSchedule(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'فیلترهای بیشتر', exact: true }).click();
  await page.getByRole('combobox', { name: 'وضعیت' }).click();
  await page.getByRole('option', { name: 'با تاخیر', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'حذف فیلتر وضعیت: با تاخیر', exact: true }),
  ).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  test(`/pm-schedule/overview with more filters open and one set has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-schedule/overview', colourScheme, filterPmSchedule);
  });

  test(`/pm-schedule/overview's table view has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-schedule/overview', colourScheme, showPmScheduleTable);
  });

  test(`/pm-schedule/overview's occurrence details dialog has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-schedule/overview', colourScheme, openPmOccurrenceDetails);
  });

  test(`/pm-schedule/overview's busy day list has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-schedule/overview', colourScheme, openPmBusyDay);
  });
}

/**
 * The edit-details dialog a corrected `/boms` row's «جزئیات ویرایش» opens (issue #73) — an item of
 * the row's «عملیات بیشتر» menu since issue #135.
 */
for (const colourScheme of colourSchemes) {
  test(`/boms with a daily BOM's edit details open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/boms', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'عملیات بیشتر برای SO-1234', exact: true }).click();
      await opened.getByRole('menuitem', { name: 'جزئیات ویرایش', exact: true }).click();
      const dialog = opened.getByRole('dialog', { name: 'جزئیات ویرایش' });
      await expect(dialog.getByRole('list', { name: 'جزئیات ویرایش' })).toBeVisible();
    });
  });
}

/**
 * The preview `/boms` opens once a daily BOM is registered (issue #50) is reachable only by
 * registering one, so the form is filled and submitted against the stubs above (`POST /api/boms`
 * answers id 99). Its lines cover both weight-difference pills — one above its standard, one below —
 * and one line on its standard, whose cell is empty; every pill value is more than one character so
 * axe grades its contrast rather than skipping it.
 */
async function openBomPreview(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'افزودن آنالیز روزانه' }).click();
  const form = page.getByRole('dialog', { name: 'ثبت آنالیز روزانه جدید' });
  // The order is looked up as the number field is left; its one MI code is chosen for the visitor.
  await form.getByLabel('شماره سفارش').fill('SO-9999');
  await form.getByLabel('شماره ردیابی').fill('TN-9999');
  await expect(form.getByRole('combobox', { name: 'کد MI', exact: true })).toContainText('1234');
  // Issue #143: the weights are the sample's, measured on a sample of a required length.
  await form.getByRole('spinbutton', { name: 'طول نمونه (سانتی‌متر)', exact: true }).fill('100');
  await form.getByLabel('وزن «مادهٔ اولیهٔ نمونه» (گرم)').fill('150');
  await form.getByRole('button', { name: 'ثبت آنالیز' }).click();
  const preview = page.getByRole('dialog', { name: 'پیش‌نمایش آنالیز روزانه' });
  await expect(preview.getByRole('table', { name: 'اختلاف وزن مواد اولیه' })).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  test(`/boms with a registered daily BOM's preview open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/boms', colourScheme, openBomPreview);
  });
}

/**
 * The offer `/products` makes once a new product is registered (MI design: its MI first, issue
 * #128's standard BOM after), and the MI form it opens with that product fixed, are reachable only
 * by registering one: `POST /api/products` answers the product.
 */
const OFFER_MI = 'محصول با موفقیت ثبت شد. آیا می‌خواهید برای این محصول روش تولید تعریف کنید؟';

async function stubProductRegistration(page: Page): Promise<void> {
  await page.route('**/api/products', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 201,
          json: {
            id: '3',
            name: 'محصول تازه',
            naming: 'automatic',
            code: '09',
            folderId: null,
            fullName: 'محصول تازه',
            fullCode: '09',
          },
        })
      : route.fallback(),
  );
}

/**
 * Waits for the list to be gone, since until it has faded out its backdrop takes the next click.
 */
async function chooseOption(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole('dialog').getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

/** The open product form's family and one of its values each (issue #149). */
async function chooseClassification(page: Page): Promise<void> {
  await chooseOption(page, 'خانواده محصول', 'شبکه');
  await chooseOption(page, 'نوع کابل', 'UTP');
  await chooseOption(page, 'مارک', 'NEXANS');
}

async function openMiOffer(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'محصول جدید', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'افزودن محصول' });
  await chooseClassification(page);
  await form.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await expect(page.getByRole('dialog', { name: OFFER_MI })).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  test(`/products' MI offer after a registration has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubProductRegistration(page);
    await auditRoute(page, '/products', colourScheme, openMiOffer);
  });

  test(`/products' MI form for the product just registered has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubProductRegistration(page);
    await auditRoute(page, '/products', colourScheme, async (opened) => {
      await openMiOffer(opened);
      await opened
        .getByRole('dialog', { name: OFFER_MI })
        .getByRole('button', { name: 'بله، افزودن روش تولید (MI)', exact: true })
        .click();
      const form = opened.getByRole('dialog', { name: 'ثبت روش تولید (MI) جدید' });
      await expect(form.getByText('محصول تازه')).toBeVisible();
    });
  });
}

/**
 * The MI page's dialogs (MI design): its registration form refused empty, an MI's edit, the
 * standard BOM offer once an MI is registered, and the System Admin's correction of an MI in use —
 * a material added and «ثبت روش تولید (MI)» refused as in use (a test-local `PATCH` stub answering
 * `record-has-dependents`), so `StandardWeightsDialog` asks its weight on the MI's one standard
 * BOM; «ادامه» pressed empty, so its field error is graded too.
 */
async function openMiRowMenuItem(page: Page, miCode: string, item: string): Promise<void> {
  await page.getByRole('button', { name: `عملیات بیشتر برای ${miCode}`, exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

async function stubMiInUse(page: Page): Promise<void> {
  await page.route('**/api/materials', (route) =>
    route.fulfill({
      json: [
        { id: '1', name: 'مادهٔ اولیهٔ نمونه', code: 'RM-001' },
        { id: '2', name: 'مادهٔ اولیهٔ تازه', code: 'RM-002' },
      ],
    }),
  );
  await page.route('**/api/manufacturing-instructions/mi-1', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 409,
          contentType: 'application/problem+json',
          json: {
            type: 'https://my-api-doc.dev/problems/record-has-dependents',
            title: 'Record has dependents',
            status: 409,
            recordType: 'ManufacturingInstruction',
            dependents: [{ kind: 'standard-bom', count: 1, names: ['1234'] }],
          },
        })
      : route.fallback(),
  );
}

async function openStandardWeightsRefusedEmpty(page: Page): Promise<void> {
  await openMiRowMenuItem(page, '1234', 'ویرایش');
  const form = page.getByRole('dialog', { name: 'ویرایش روش تولید (MI) 1234' });
  await form.getByRole('button', { name: 'افزودن مواد اولیه', exact: true }).click();
  // Wait for the added row before picking into it: `.last()` resolves at click time.
  const materialPickers = form.getByRole('combobox', { name: 'اسم مواد اولیه' });
  await expect(materialPickers).toHaveCount(2);
  await materialPickers.nth(1).click();
  await page.getByRole('option', { name: 'مادهٔ اولیهٔ تازه' }).click();
  await expect(materialPickers.nth(1)).toHaveValue('مادهٔ اولیهٔ تازه');
  await form.getByRole('button', { name: 'ثبت روش تولید (MI)' }).click();
  const weights = page.getByRole('dialog', { name: 'وزن استاندارد مواد اولیه تازه', exact: true });
  await expect(
    weights.getByLabel(/^وزن استاندارد مادهٔ اولیهٔ تازه جز جز نمونه آنالیز استاندارد /),
  ).toBeVisible();
  await weights.getByRole('button', { name: 'ادامه', exact: true }).click();
  await expect(weights.getByText('وزن استاندارد را وارد کنید.')).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  test(`/manufacturing-instructions' registration form refused empty has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/manufacturing-instructions', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'افزودن روش تولید (MI)', exact: true }).click();
      const form = opened.getByRole('dialog', { name: 'ثبت روش تولید (MI) جدید' });
      await form.getByRole('button', { name: 'ثبت روش تولید (MI)', exact: true }).click();
      await expect(form.getByText('کد MI را وارد کنید.')).toBeVisible();
    });
  });

  test(`/manufacturing-instructions' edit form has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/manufacturing-instructions', colourScheme, async (opened) => {
      await openMiRowMenuItem(opened, '1234', 'ویرایش');
      const form = opened.getByRole('dialog', { name: 'ویرایش روش تولید (MI) 1234' });
      await expect(form.getByRole('combobox', { name: 'اسم مواد اولیه' })).toHaveValue(
        'مادهٔ اولیهٔ نمونه',
      );
    });
  });

  test(`/manufacturing-instructions' standard BOM offer after a registration has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await page.route(
      (url) => url.pathname === '/api/manufacturing-instructions',
      (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({
              status: 201,
              json: {
                id: 'mi-3',
                miCode: '9001',
                standardLength: 305,
                productId: '1',
                productName: 'محصول نمونه',
                productCode: 'TMP-1',
                components: [],
                standardBomCount: 0,
                currentStandardBomId: null,
              },
            })
          : route.fallback(),
    );
    await auditRoute(page, '/manufacturing-instructions', colourScheme, async (opened) => {
      await openMiRowMenuItem(opened, '1234', 'تعریف روش تولید (MI) مشابه');
      const form = opened.getByRole('dialog', { name: 'ثبت روش تولید (MI) جدید' });
      await form.getByRole('textbox', { name: 'کد MI', exact: true }).fill('9001');
      await form.getByRole('button', { name: 'ثبت روش تولید (MI)', exact: true }).click();
      await expect(
        opened.getByRole('button', { name: 'بله، تعریف آنالیز استاندارد', exact: true }),
      ).toBeVisible();
    });
  });

  test(`/manufacturing-instructions' standard weights of a correction's added material, refused empty, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubMiInUse(page);
    await auditRoute(
      page,
      '/manufacturing-instructions',
      colourScheme,
      openStandardWeightsRefusedEmpty,
    );
  });
}

/**
 * «تعریف محصول مشابه» / «تعریف آنالیز مشابه» (issue #133): a row menu's item opens the create form
 * pre-filled from the stubbed record — the only way its filled rows (components and materials, or
 * every standard weight) are on screen in a create form.
 */
async function openSimilarFromRowMenu(
  page: Page,
  rowName: string,
  item: string,
  dialogName: string,
): Promise<void> {
  await page.getByRole('button', { name: `عملیات بیشتر برای ${rowName}`, exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
  await expect(page.getByRole('dialog', { name: dialogName })).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  test(`/products' create form pre-filled from a similar product has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/products', colourScheme, async (opened) => {
      await openNodeMenuItem(opened, 'شبکه UTP LEGRAND', 'تعریف محصول مشابه');
      const form = opened.getByRole('dialog', { name: 'افزودن محصول' });
      await expect(form.getByRole('combobox', { name: 'مارک' })).toContainText('LEGRAND');
      await expect(form.getByText('شبکه UTP LEGRAND', { exact: true })).toBeVisible();
    });
  });

  // Issue #141: the form in manual naming, saved with nothing chosen or typed — the family and
  // «نام کامل» each refused under their own field.
  test(`/products' create form in manual naming, refused empty, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/products', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'محصول جدید', exact: true }).click();
      const form = opened.getByRole('dialog', { name: 'افزودن محصول' });
      await form
        .getByRole('radiogroup', { name: 'نحوه نام‌گذاری', exact: true })
        .getByRole('radio', { name: 'دستی', exact: true })
        .click();
      await form.getByRole('textbox', { name: 'نام کامل', exact: true }).fill('');
      await form.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(form.locator('mat-error')).toHaveCount(2);
    });
  });

  test(`/standard-boms' create form pre-filled from a similar standard BOM has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/standard-boms', colourScheme, async (opened) => {
      await openSimilarFromRowMenu(
        opened,
        '1234',
        'تعریف آنالیز مشابه',
        'ثبت آنالیز استاندارد جدید',
      );
      await expect(
        opened.getByRole('spinbutton', { name: 'وزن استاندارد «مادهٔ اولیهٔ نمونه» (گرم)' }),
      ).toHaveValue('150');
    });
  });
}

/**
 * The multi-select filter dialog (issue #113), graded mid-use: two values chosen (so the
 * «انتخاب‌های فعلی» chips are drawn), then a search matching both whose Enter guesses nothing (so
 * the polite «چند نتیجه یافت شد…» message and the scoped «انتخاب همه N نتیجه جستجو» are on screen).
 */
async function useStatusFilter(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'فیلتر وضعیت تایید', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'فیلتر وضعیت تایید' });
  await dialog.getByRole('checkbox', { name: 'تایید', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'عدم تایید', exact: true }).check();
  const search = dialog.getByRole('searchbox', { name: 'جستجو در مقادیر' });
  await search.fill('تایید');
  await search.press('Enter');
  await expect(dialog.getByText('چند نتیجه یافت شد؛ مورد موردنظر را انتخاب کنید')).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'انتخاب‌های فعلی' })).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  test(`/boms with a filter dialog in use has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/boms', colourScheme, useStatusFilter);
  });
}

/** Finance area 4: the account whose page and dialogs are audited. */
const ACCOUNT_ROUTE = '/finance/customer-accounts/02%2F1%2F002';

/** Finance area 6: a figure of the sales cash plan opened on the records it is made of. */
async function openSalesPlanFigure(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^چک‌های دریافتی بهمن ۱۴۰۵/ }).click();
  await expect(
    page.getByRole('dialog', { name: 'چک‌های دریافتی · بهمن ۱۴۰۵', exact: true }),
  ).toBeVisible();
}

/** Finance area 8: every group of follow-ups open at once. */
async function openEveryFollowUp(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^پیش‌فاکتور یافت نشد: / }).click();
  await expect(page.getByRole('table', { name: 'پیش‌فاکتور یافت نشد', exact: true })).toBeVisible();
}

/** Finance area 8: a state whose only cheque is outside the range, so the list is empty and says so. */
async function showNoCheque(page: Page): Promise<void> {
  await expect(page.getByText('۱ چک با این وضعیت بیرون بازه است.')).toBeVisible();
}

const TRIAGE_ROUTE = '/finance/receipt-triage';

/** A receipt's decisions, one with a reason and one without. */
async function openTriageHistory(page: Page): Promise<void> {
  const dialog = await openProformaMove(page, 'سابقه: دریافت سند 550', 'سابقه دریافت');
  await expect(dialog.getByRole('table', { name: 'سابقه دریافت', exact: true })).toBeVisible();
}

/** A receipt set aside without a reason: the field's error is shown. */
async function setAsideWithoutReason(page: Page): Promise<void> {
  const dialog = await openProformaMove(page, 'کنار گذاشتن: چک 594227', 'کنار گذاشتن دریافت');
  await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
  await expect(dialog.getByText('دلیل را بنویسید.')).toBeVisible();
}

/** The signed-in user a treasurer, who reaches one page. */
async function seedTreasurer(page: Page): Promise<void> {
  await seedAuthenticatedPage(page);
  await page.route('**/api/users/me', (route) =>
    route.fulfill({
      json: { id: '2', name: 'خزانه‌دار نمونه', username: 'treasurer', role: 'treasurer' },
    }),
  );
}

/** Finance area 4: the account list searched for a customer it does not hold. */
async function searchForNoAccount(page: Page): Promise<void> {
  await page.getByRole('searchbox', { name: 'جستجوی نام یا کد تفصیلی', exact: true }).fill('تهران');
  await expect(page.getByText('حسابی با این نام یا کد تفصیلی یافت نشد.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'پاک کردن جستجو', exact: true })).toBeVisible();
}

/** Finance area 1: the list with «همه» chosen, so a void and a closed pro-forma are on it. */
async function showEveryProforma(page: Page): Promise<void> {
  await page.getByRole('combobox', { name: 'وضعیت' }).click();
  await page.getByRole('option', { name: 'همه', exact: true }).click();
  await expect(page.getByRole('cell', { name: '1405070101', exact: true })).toBeVisible();
}

/** The list of invoices without a pro-forma with every one shown, whatever its terms. */
async function showEveryInvoice(page: Page): Promise<void> {
  await page.getByRole('combobox', { name: 'وضعیت' }).click();
  await page.getByRole('option', { name: 'همه', exact: true }).click();
  await expect(page.getByRole('link', { name: 'فاکتور inv-3', exact: true })).toBeVisible();
  await waitForRenderToSettle(page);
}

async function expectPayingAccountLinks(page: Page, count: number): Promise<void> {
  await expect(page.getByRole('link', { name: /^حساب مشتری 02/ })).toHaveCount(count);
}

/** Area 7: the reductions short of what is due, and the forecast ticked with no day: both errors shown. */
async function sendIncompleteReturnDecision(page: Page): Promise<void> {
  const name = 'تعیین تکلیف مرجوعی 7811 فاکتور 10347';
  const dialog = await openProformaMove(page, name, name);
  await dialog
    .getByRole('textbox', { name: 'کسر از قسط 1 فاکتور 10347', exact: true })
    .fill('6000000');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByText('تاریخ پیش‌بینی را انتخاب کنید.')).toBeVisible();
}

/** An invoice's terms dialog with its warning and both kinds of due date, sent with rows lacking. */
async function sendIncompleteInvoiceTerms(page: Page): Promise<void> {
  const dialog = await openProformaMove(page, 'ثبت شرایط تسویه', 'ثبت شرایط تسویه');
  await dialog.getByRole('button', { name: 'افزودن ردیف', exact: true }).click();
  const second = dialog.getByRole('group', { name: 'ردیف 2', exact: true });
  await second.getByRole('combobox', { name: 'مبنای سررسید' }).click();
  await page.getByRole('option', { name: 'تاریخ مشخص', exact: true }).click();
  await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
  await expect(second.getByText('تاریخ سررسید را انتخاب کنید.')).toBeVisible();
}

/** Finance areas 1 and 2: a dialog of a pro-forma's page, opened from its button there. */
async function openProformaMove(page: Page, move: string, title: string): Promise<Locator> {
  await page.getByRole('button', { name: move, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: title, exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Finance area 7b: a replacement with the old pro-forma chosen, its effect on screen, and a reason. */
async function fillReplacement(page: Page): Promise<Locator> {
  const dialog = await openProformaMove(page, 'ثبت جایگزینی', 'ثبت جایگزینی');
  await dialog.getByRole('combobox', { name: 'پیش‌فاکتور قبلی' }).click();
  await page.getByRole('option', { name: /^\s*1405090801/ }).click();
  await expect(dialog.getByRole('table', { name: 'اثر بر پیش‌پرداخت' })).toBeVisible();
  await dialog.getByRole('textbox', { name: 'دلیل' }).fill('تغییر سایز کابل');
  return dialog;
}

/** Finance area 7b: the void of a paid pro-forma, saying what goes to the customer's credit. */
async function openPaidVoid(page: Page): Promise<void> {
  const dialog = await openProformaMove(page, 'ابطال', 'ابطال پیش‌فاکتور');
  await expect(dialog.getByRole('table', { name: 'اثر بر پیش‌پرداخت' })).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  test(`/finance/proformas/1's replacement dialog, filled, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas/1', colourScheme, async (opened) => {
      await fillReplacement(opened);
    });
  });

  test(`/finance/proformas/1's replacement dialog with its choices open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas/1', colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'ثبت جایگزینی', 'ثبت جایگزینی');
      await dialog.getByRole('combobox', { name: 'پیش‌فاکتور قبلی' }).click();
      await expect(opened.getByRole('option', { name: /^\s*1405082101/ })).toBeDisabled();
    });
  });

  test(`/finance/proformas/1's replacement refused, in its dialog, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/finance/proformas/1/link', {
      type: `${PROBLEMS}/proforma-ending-changed`,
    });
    await auditRoute(page, '/finance/proformas/1', colourScheme, async (opened) => {
      const dialog = await fillReplacement(opened);
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  test(`/finance/proformas/2's void dialog with its effect has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas/2', colourScheme, openPaidVoid);
  });

  test(`/finance/proformas/2's link removal sent without a reason has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas/2', colourScheme, async (opened) => {
      const name = 'حذف پیوند proforma-lost';
      const dialog = await openProformaMove(opened, name, name);
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByText('دلیل را بنویسید.')).toBeVisible();
    });
  });

  test(`/finance/proformas with every status shown has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas', colourScheme, showEveryProforma);
  });

  test(`/finance/proformas/1's approval dialog has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas/1', colourScheme, async (opened) => {
      await openProformaMove(opened, 'تأیید', 'تأیید پیش‌فاکتور');
    });
  });

  test(`/finance/proformas/1's void dialog sent without a reason has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas/1', colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'ابطال', 'ابطال پیش‌فاکتور');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByText('دلیل را بنویسید.')).toBeVisible();
    });
  });

  test(`/finance/proformas/2's close refused, in its dialog, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/finance/proformas/2/closure', {
      type: `${PROBLEMS}/proforma-move-not-allowed`,
    });
    await auditRoute(page, '/finance/proformas/2', colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'مختومه کردن', 'مختومه کردن پیش‌فاکتور');
      await dialog.getByRole('textbox', { name: 'دلیل' }).fill('پرداخت کامل شد');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  // Finance area 2: the settlement dialogs, opened from their sections' buttons.
  test(`/finance/proformas/1's empty terms dialog has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas/1', colourScheme, async (opened) => {
      await openProformaMove(opened, 'ویرایش شرایط تسویه', 'ویرایش شرایط تسویه');
    });
  });

  test(`/finance/proformas/2's terms dialog sent without a reason has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas/2', colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'ویرایش شرایط تسویه', 'ویرایش شرایط تسویه');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByText('دلیل را بنویسید.')).toBeVisible();
    });
  });

  test(`/finance/proformas/2's deliveries dialog refused has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/finance/proformas/2/deliveries', {
      type: `${PROBLEMS}/delivery-in-use`,
      terms: ['قسط 1'],
    });
    await auditRoute(page, '/finance/proformas/2', colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'ویرایش برنامه تحویل', 'ویرایش برنامه تحویل');
      await dialog.getByRole('button', { name: 'حذف تحویل 2', exact: true }).click();
      await dialog.getByRole('textbox', { name: 'دلیل' }).fill('مرحله دوم لغو شد');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  // Finance area 3: the conversion dialog with its proposal, refused; the undo dialog sent empty.
  test(`/finance/proformas/2's conversion dialog refused has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/finance/proformas/2/invoices/inv-10347/conversion', {
      type: `${PROBLEMS}/conversion-firm-total-mismatch`,
    });
    await auditRoute(page, '/finance/proformas/2', colourScheme, async (opened) => {
      const dialog = await openProformaMove(
        opened,
        'تبدیل فاکتور 10347 به تعهد قطعی',
        'تبدیل فاکتور 10347 به تعهد قطعی',
      );
      await expect(dialog.getByRole('group', { name: 'تعهد قطعی قسط 1' })).toBeVisible();
      await dialog.getByRole('button', { name: 'تبدیل', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  test(`/finance/proformas/2's undo dialog sent without a reason has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas/2', colourScheme, async (opened) => {
      const dialog = await openProformaMove(
        opened,
        'برگشت تبدیل فاکتور inv-10301',
        'برگشت تبدیل فاکتور inv-10301',
      );
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByText('دلیل را بنویسید.')).toBeVisible();
    });
  });

  test(`a sales cash plan figure's records have no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/sales-plan', colourScheme, openSalesPlanFigure);
  });

  // Finance area 8: every group open, and an empty list that says what is outside its range.
  test(`/finance/follow-ups with every group open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/follow-ups', colourScheme, openEveryFollowUp);
  });

  test(`/finance/cheques with nothing in its range has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(
      page,
      '/finance/cheques?to=2027-01-01&state=in-hand',
      colourScheme,
      showNoCheque,
    );
  });

  // The triage of receipts: a refusal on the page, its dialogs, and the treasurer's two pages.
  test(`a receipt's allocation to sales refused has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/finance/receipt-triage/to-sales', {
      type: `${PROBLEMS}/customer-account-changed`,
    });
    await auditRoute(page, TRIAGE_ROUTE, colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'تخصیص به فروش: چک 594227', exact: true }).click();
      await expect(opened.getByRole('alert')).toBeVisible();
      await expect(opened.getByRole('heading', { level: 1 })).toBeFocused();
    });
  });

  test(`a receipt set aside without a reason has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, TRIAGE_ROUTE, colourScheme, setAsideWithoutReason);
  });

  test(`a set-aside receipt's allocation to sales refused has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/finance/receipt-triage/to-sales', {
      type: `${PROBLEMS}/receipt-already-to-sales`,
    });
    await auditRoute(page, TRIAGE_ROUTE, colourScheme, async (opened) => {
      const dialog = await openProformaMove(
        opened,
        'تخصیص به فروش: دریافت سند 520',
        'تخصیص دریافت به فروش',
      );
      await dialog.getByRole('textbox', { name: 'دلیل' }).fill('واریز بابت فروش بود');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  test(`a receipt's history has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, TRIAGE_ROUTE, colourScheme, openTriageHistory);
  });

  for (const route of ['/', TRIAGE_ROUTE]) {
    test(`${route} for the treasurer has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
      page,
    }) => {
      await seedTreasurer(page);
      await auditRoute(page, route, colourScheme, async (opened) => {
        await expect(opened.getByRole('heading', { level: 1 })).toBeVisible();
      });
    });
  }

  // Finance area 3b: the whole list, and the dialogs of an invoice's own terms.
  test(`/finance/invoices with every invoice shown has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/invoices', colourScheme, showEveryInvoice);
  });

  test(`an invoice's terms dialog sent incomplete has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/invoices/inv-2', colourScheme, sendIncompleteInvoiceTerms);
  });

  test(`an invoice's terms dialog refused has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/finance/invoices/inv-1/settlement-terms', {
      type: `${PROBLEMS}/invoice-terms-total-mismatch`,
    });
    await auditRoute(page, '/finance/invoices/inv-1', colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'ویرایش شرایط تسویه', 'ویرایش شرایط تسویه');
      await dialog.getByRole('textbox', { name: 'دلیل' }).fill('مشتری چک داد');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  for (const { invoice, links } of PAID_ELSEWHERE) {
    test(`/finance/invoices/${invoice}'s links to the accounts that paid it have no WCAG A or AA accessibility violations (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, `/finance/invoices/${invoice}`, colourScheme, (opened) =>
        expectPayingAccountLinks(opened, links),
      );
    });
  }

  test(`an invoice's terms removal sent without a reason has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/invoices/inv-1', colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'حذف شرایط تسویه', 'حذف شرایط تسویه');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByText('دلیل را بنویسید.')).toBeVisible();
    });
  });

  test(`/finance/customer-accounts searched with no match has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/customer-accounts', colourScheme, searchForNoAccount);
  });

  // Finance area 4: the customer account's dialogs, opened from their buttons on the page.
  test(`a customer account's allocation dialog refused has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/finance/customer-account/allocations', {
      type: `${PROBLEMS}/receipt-amount-exceeded`,
    });
    await auditRoute(page, ACCOUNT_ROUTE, colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'تخصیص دریافت سند 520', 'تخصیص دریافت سند 520');
      await dialog
        .getByRole('textbox', { name: 'مبلغ پیش‌پرداخت پیش‌فاکتور 1405090801', exact: true })
        .fill('9000000');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  test(`a customer account's credit spend sent empty has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, ACCOUNT_ROUTE, colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'تسویه از اعتبار', 'تسویه از اعتبار');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  test(`a customer account's move to credit dialog has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, ACCOUNT_ROUTE, colourScheme, async (opened) => {
      await openProformaMove(opened, 'انتقال چک 594227 به اعتبار', 'انتقال چک 594227 به اعتبار');
    });
  });

  test(`a customer account's undo sent without a reason has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, ACCOUNT_ROUTE, colourScheme, async (opened) => {
      const name = 'برگشت خرج اعتبار برای پیش‌پرداخت پیش‌فاکتور 1405090801';
      const dialog = await openProformaMove(opened, name, name);
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByText('دلیل را بنویسید.')).toBeVisible();
    });
  });

  // Finance area 5: a decision on a bounced cheque, its credit already spent.
  test(`a bounced cheque's return to unpaid refused has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/finance/customer-account/cheque-returns', {
      type: `${PROBLEMS}/credit-already-spent`,
    });
    await auditRoute(page, ACCOUNT_ROUTE, colourScheme, async (opened) => {
      const name = 'برگشت چک 594228 به پرداخت‌نشده';
      const dialog = await openProformaMove(opened, name, name);
      await dialog.getByRole('textbox', { name: 'دلیل' }).fill('مشتری نقد می‌دهد');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  // Finance area 7: a sales return's decision, with the goods going back to forecast, and its undo.
  test(`a sales return's decision refused has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, ACCOUNT_ROUTE, colourScheme, sendIncompleteReturnDecision);
  });

  test(`a sales return's decision undone without a reason has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, ACCOUNT_ROUTE, colourScheme, async (opened) => {
      const name = 'برگشت تصمیم مرجوعی 7790 فاکتور 10801';
      const dialog = await openProformaMove(opened, name, name);
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByText('دلیل را بنویسید.')).toBeVisible();
    });
  });

  test(`a customer account's opening credit refused has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/finance/customer-account/opening-credit', {
      type: `${PROBLEMS}/credit-balance-negative`,
    });
    await auditRoute(page, ACCOUNT_ROUTE, colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'ثبت اعتبار اولیه', 'ثبت اعتبار اولیه');
      await dialog.getByRole('textbox', { name: 'دلیل' }).fill('اصلاح مانده');
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  test(`recording opening obligations, refused, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, ACCOUNT_ROUTE, colourScheme, async (opened) => {
      const dialog = await openProformaMove(opened, 'ثبت تعهد اولیه', 'ثبت تعهد اولیه');
      await dialog.getByRole('button', { name: 'افزودن ردیف' }).click();
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.getByText('دلیل را بنویسید.')).toBeVisible();
    });
  });

  test(`the undo of an opening obligation has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, ACCOUNT_ROUTE, colourScheme, async (opened) => {
      await openProformaMove(opened, 'برگشت تعهد اولیه', 'برگشت تعهد اولیه');
    });
  });

  test(`a pro-forma not in the sales data has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/finance/proformas/no-such', colourScheme);
  });
}

/**
 * Issue #180: a customer account's row actions sit in a wrapper inside a real table cell. On the
 * `<td>` itself `.cell-actions`' flex stopped it being a cell, so when «شرح» or «هشدار» wrapped, the
 * line under that row broke beside «هشدار». Every cell of a row ends where the row ends, and the
 * buttons are centred in it.
 */
test("a customer account's row lines run unbroken under a wrapped receipt", async ({ page }) => {
  await seedAuthenticatedPage(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(ACCOUNT_ROUTE);
  await expect(page.getByRole('table', { name: 'دریافت‌ها' })).toBeVisible();
  await waitForRenderToSettle(page);

  for (const name of ['دریافت‌ها', 'مرجوعی‌ها', 'تسویه‌های فعال']) {
    const rows = await page.getByRole('table', { name }).evaluate((table) =>
      [...table.querySelectorAll('tbody tr')].map((row) => {
        const box = row.getBoundingClientRect();
        const actions = row.querySelector('td:last-child .cell-actions')?.getBoundingClientRect();
        return {
          text: row.textContent ?? '',
          bottom: box.bottom,
          height: box.height,
          centre: box.top + box.height / 2,
          cellBottoms: [...row.querySelectorAll('td')].map(
            (cell) => cell.getBoundingClientRect().bottom,
          ),
          actionsCentre: actions ? actions.top + actions.height / 2 : null,
        };
      }),
    );
    expect(rows.length, `«${name}» has rows`).toBeGreaterThan(0);

    if (name === 'دریافت‌ها') {
      const wrapped = rows.find((row) => row.text.includes('rcp-410-1'));
      expect(wrapped?.height, 'the receipt Nosa lost wraps').toBeGreaterThan(rows[0].height);
    }

    for (const [index, row] of rows.entries()) {
      const where = `«${name}» row ${index + 1}`;
      for (const bottom of row.cellBottoms) {
        expect(
          Math.abs(bottom - row.bottom),
          `${where}: a cell ends above its row`,
        ).toBeLessThanOrEqual(1);
      }
      expect(row.actionsCentre, `${where}: its actions' wrapper`).not.toBeNull();
      expect(
        Math.abs((row.actionsCentre ?? 0) - row.centre),
        `${where}: its actions are off centre`,
      ).toBeLessThanOrEqual(2);
    }
  }
});

/**
 * Issue #101: an empty field must be reachable at its own centre. In the empty registration form
 * an unfloated label sits inside its input, and a half-width «شماره سفارش» had its label's
 * asterisk at the input's centre — so the point a pointer (and an automated browser's occlusion
 * check) aims at hit the label instead of the field. axe does not grade this; it is checked here,
 * on the desktop width where the form shows two fields to a row.
 */
test('/boms registration form: every empty text field is hit at its own centre', async ({
  page,
}) => {
  await seedAuthenticatedPage(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/boms');
  await page.getByRole('button', { name: 'افزودن آنالیز روزانه' }).click();
  const form = page.getByRole('dialog', { name: 'ثبت آنالیز روزانه جدید' });
  await expect(form.getByRole('textbox', { name: 'شماره سفارش', exact: true })).toBeVisible();
  await waitForRenderToSettle(page);

  for (const name of ['شماره سفارش', 'شماره ردیابی']) {
    const hitAtCentre = await form.getByRole('textbox', { name, exact: true }).evaluate((input) => {
      const box = input.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return hit === input || input.contains(hit);
    });
    expect(hitAtCentre, `«${name}» is covered at its centre`).toBe(true);
  }
});

/**
 * Issue #101: a one-material registration fits the dialog at 1280×720 without scrolling. With one
 * field to a row the composition overflowed, typing the weight scrolled «شماره سفارش» out of the
 * dialog's scrollport, and a check of that field's visibility (an automated browser's
 * `elementFromPoint` at its centre) read "the form is gone" while the registration was still in
 * flight. The stubbed order has one MI code, so the form picks it and shows its one material.
 */
test('/boms registration form: a one-material composition keeps «شماره سفارش» in view', async ({
  page,
}) => {
  await seedAuthenticatedPage(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/boms');
  await page.getByRole('button', { name: 'افزودن آنالیز روزانه' }).click();
  const form = page.getByRole('dialog', { name: 'ثبت آنالیز روزانه جدید' });
  const orderNumber = form.getByRole('textbox', { name: 'شماره سفارش', exact: true });
  await orderNumber.fill('SO-9999');
  await form.getByRole('textbox', { name: 'شماره ردیابی', exact: true }).fill('TN-9999');
  // Issue #143: typed as the acceptance suite does, before the weights; it shares a row with
  // «نام محصول», so the form is no taller than before it.
  await form.getByRole('spinbutton', { name: 'طول نمونه (سانتی‌متر)', exact: true }).fill('100');
  const weight = form.getByLabel('وزن «مادهٔ اولیهٔ نمونه» (گرم)');
  await weight.fill('150');
  await waitForRenderToSettle(page);

  const hitAtCentre = await orderNumber.evaluate((input) => {
    const box = input.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return hit === input || input.contains(hit);
  });
  expect(hitAtCentre, '«شماره سفارش» scrolled out of view').toBe(true);
});

/**
 * `/orders`' «تعریف سفارش» dialog (issue #101) is reachable only by a click. It is graded submitted
 * empty, so both field errors — the order number's and the «روش‌های تولید (MI)» select's — are on screen.
 */
for (const colourScheme of colourSchemes) {
  test(`/orders' define dialog, submitted empty, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/orders', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'تعریف سفارش', exact: true }).click();
      const dialog = opened.getByRole('dialog', { name: 'تعریف سفارش' });
      await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
      await expect(dialog.locator('mat-error')).toHaveCount(2);
    });
  });
}

/**
 * `/orders`' details dialog (issue #114; a panel in #111) opens only on a click. «SO-9999» has
 * daily BOMs, so the seeded System Admin sees all three actions enabled in its footer (the danger
 * action among them).
 */
/** `/orders`' two hints and its description, in two parts (issue #166). */
const ORDERS_POINTER_HINT = 'برای مشاهده جزئیات هر سفارش روی ردیف آن کلیک کنید.';
const ORDERS_TOUCH_HINT = 'برای دیدن جزئیات هر سفارش روی کارت آن بزنید.';
const ORDERS_DESCRIPTION = 'هر سفارش و روش‌های تولید تخصیص‌یافته به آن';
const ORDERS_DESCRIPTION_DETAIL = '؛ آنالیز روزانه فقط با همین کدها ثبت می‌شود';

const orderDetailsDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'جزئیات سفارش SO-9999' });

async function openOrderDetails(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'جزئیات سفارش SO-9999', exact: true }).click();
  await expect(orderDetailsDialog(page)).toBeVisible();
}

/**
 * Opens «ORD-5002» (two MI codes, no daily BOMs) on `/orders` and waits for the dialog's opening
 * transition to end: the surface grows from `scale(0.8)`, so a box measured earlier is too small.
 */
async function openOrderWithTwoCodes(page: Page): Promise<Locator> {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/orders');
  await page.getByRole('button', { name: 'جزئیات سفارش ORD-5002', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'جزئیات سفارش ORD-5002' });
  await expect(dialog).toBeVisible();
  // Until the open transition has started nothing is animating yet, so wait for the surface's
  // scale to be gone from every box between the content and the dialog, then for any transition.
  await expect
    .poll(() =>
      dialog.evaluate((element) => {
        const boxes: Element[] = [];
        for (
          let box = element.querySelector('.order-details');
          box && box !== element;
          box = box.parentElement
        ) {
          boxes.push(box);
        }
        return boxes.length > 0 && boxes.every((box) => getComputedStyle(box).transform === 'none');
      }),
    )
    .toBe(true);
  await dialog.evaluate((element) =>
    Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)),
  );
  return dialog;
}

/** A box's edges and size, for layout checks. */
async function boxOf(locator: Locator): Promise<DOMRect> {
  return locator.evaluate((element) => element.getBoundingClientRect().toJSON() as DOMRect);
}

/** Each MI code's box and its product's, with the width its row offers. */
async function orderCodeRows(dialog: Locator) {
  return dialog.getByRole('list', { name: 'روش‌های تولید (MI)' }).evaluate((list) =>
    Array.from(list.querySelectorAll<HTMLLIElement>(':scope > li')).map((row) => {
      const code = (row.querySelector('.order-codes__code') as HTMLElement).getBoundingClientRect();
      const product = (
        row.querySelector('.order-codes__product') as HTMLElement
      ).getBoundingClientRect();
      return {
        codeTop: code.top,
        codeBottom: code.bottom,
        productTop: product.top,
        productWidth: product.width,
        rowWidth: row.clientWidth,
      };
    }),
  );
}

/** Issue #165: on a desktop the order details stay as they were — 34rem, codes beside products. */
test('order details stay a 34rem dialog on a desktop', async ({ page }) => {
  await seedAuthenticatedPage(page);
  const dialog = await openOrderWithTwoCodes(page);

  const surface = await boxOf(dialog);
  expect(surface.width, 'the dialog keeps its 34rem').toBeGreaterThanOrEqual(530);
  expect(surface.width, 'the dialog keeps its 34rem').toBeLessThanOrEqual(560);

  const [first] = await orderCodeRows(dialog);
  expect(
    Math.abs(first.productTop - first.codeTop),
    'a code and its product share a row',
  ).toBeLessThanOrEqual(4);

  const edit = await boxOf(dialog.getByRole('button', { name: 'ویرایش', exact: true }));
  const remove = await boxOf(dialog.getByRole('button', { name: 'حذف', exact: true }));
  expect(Math.abs(remove.top - edit.top), 'the footer is one row').toBeLessThanOrEqual(1);
});

for (const colourScheme of colourSchemes) {
  test(`/orders with an order's details open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/orders', colourScheme, openOrderDetails);
  });

  test(`/orders' «افزودن روش تولید (MI)» dialog, its autocomplete open, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    // The order opened holds MI 1234 only, so the shared stubs' MI 5678 is offered.
    await auditRoute(page, '/orders', colourScheme, async (opened) => {
      await openOrderDetails(opened);
      await orderDetailsDialog(opened)
        .getByRole('button', { name: 'افزودن روش تولید (MI)', exact: true })
        .click();
      const dialog = opened.getByRole('dialog', { name: 'افزودن روش تولید (MI)' });
      await dialog.getByRole('combobox', { name: 'روش تولید (MI)', exact: true }).click();
      await expect(opened.getByRole('option')).not.toHaveCount(0);
    });
  });
}

/**
 * The accounting-Excel change list `/materials` opens (issue #74) is reachable only by choosing a
 * file, so the hidden input is given one and the preview is stubbed: a registration, a code change
 * whose code is taken (an error row) and a rename. It is graded in its refused state — «تایید»
 * answered by a stubbed `material-import-has-invalid-rows` — so the error rows' tint and the
 * dialog's alert are on screen and their contrast graded too.
 */
async function openMaterialImportChangeList(page: Page): Promise<void> {
  await page.route('**/api/materials/import-preview', (route) =>
    route.fulfill({
      json: {
        changes: [
          {
            row: 3,
            kind: 'register',
            name: 'آلومینیوم',
            code: 'A-1',
            materialId: null,
            previousName: null,
            previousCode: null,
            errors: [],
          },
          {
            row: 4,
            kind: 'changeCode',
            name: 'مادهٔ اولیهٔ نمونه',
            code: 'B-1',
            materialId: '1',
            previousName: 'مادهٔ اولیهٔ نمونه',
            previousCode: 'RM-001',
            errors: ['code-taken', 'material-targeted-twice'],
          },
          {
            row: 5,
            kind: 'rename',
            name: 'برنج زرد',
            code: 'B-1',
            materialId: '2',
            previousName: 'برنج',
            previousCode: 'B-1',
            errors: [],
          },
        ],
      },
    }),
  );
  await page.route('**/api/materials/imports', (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/problem+json',
      json: {
        type: 'https://my-api-doc.dev/problems/material-import-has-invalid-rows',
        title: 'Material Import Has Invalid Rows',
        status: 400,
        rows: [{ row: 4, name: 'مادهٔ اولیهٔ نمونه', code: 'B-1', errors: ['code-taken'] }],
      },
    }),
  );

  await page.locator('input[type="file"]').setInputFiles({
    name: 'Book1.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('stubbed'),
  });
  const dialog = page.getByRole('dialog', { name: 'لیست تغییرات بارگذاری از اکسل' });
  await expect(dialog.getByRole('button', { name: 'حذف ردیف 4' })).toBeVisible();
  await dialog.getByRole('button', { name: 'تایید', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  test(`/materials with a refused Excel change list open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/materials', colourScheme, openMaterialImportChangeList);
  });
}

/**
 * The PM-plan import report `/pm-plans` opens (issue #127) is reachable only by choosing a file, so
 * the hidden input is given one and the check is stubbed. The check is graded with every section on
 * screen — errors (one with an empty value), a row it would add, one already in force and one
 * differing from the active row — so the error colour, the notice and every table are graded; the
 * result is graded after «تایید», answered by a stubbed import.
 */
const PM_PLAN_IMPORT_ITEM = {
  cell: 'C3',
  equipmentId: 'e1',
  equipmentName: 'اکسترودر نمونه',
  activityId: 'a1',
  activityName: 'تعویض روغن',
  intervalDays: 30,
  firstDueDate: '2026-11-21',
};

function pmPlanImportReport(errors: object[]): object {
  return {
    sheetName: 'pm',
    counts: { toCreate: 1, alreadyExisting: 1, conflicts: 1, errors: errors.length },
    errors,
    toCreate: [PM_PLAN_IMPORT_ITEM],
    alreadyExisting: [
      {
        ...PM_PLAN_IMPORT_ITEM,
        cell: 'D3',
        activityId: 'a2',
        activityName: 'بررسی تابلو برق',
        intervalDays: 7,
      },
    ],
    conflicts: [
      {
        ...PM_PLAN_IMPORT_ITEM,
        cell: 'C4',
        equipmentId: 'e3',
        equipmentName: 'دستگاه بدون برنامه',
        existingIntervalDays: 15,
        existingFirstDueDate: '2026-09-23',
        differences: ['intervalDays', 'firstDueDate'],
      },
    ],
  };
}

async function choosePmPlanWorkbook(page: Page, checked: object): Promise<void> {
  await page.route('**/api/pm-plan-imports/preview', (route) => route.fulfill({ json: checked }));
  await page.route('**/api/pm-plan-imports', (route) =>
    route.fulfill({ status: 201, json: pmPlanImportReport([]) }),
  );
  await page.locator('input[type="file"]').setInputFiles({
    name: 'pm.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('stubbed'),
  });
}

for (const colourScheme of colourSchemes) {
  test(`/pm-plans with a PM plan import check open, errors included, has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-plans', colourScheme, async (opened) => {
      await choosePmPlanWorkbook(
        opened,
        pmPlanImportReport([
          {
            sheet: 'pm',
            cell: 'E1',
            row: 1,
            column: 'E',
            value: 'روغن کاری',
            reason: 'activity-not-found',
            message: 'فعالیت تعریف نشده است',
          },
          {
            sheet: 'pm',
            cell: 'B4',
            row: 4,
            column: 'B',
            value: '',
            reason: 'first-due-date-required',
            message: 'اولین موعد خالی است',
          },
        ]),
      );
      const dialog = opened.getByRole('dialog', { name: 'بارگذاری برنامه PM از اکسل' });
      await expect(dialog.getByRole('region', { name: 'خطاها', exact: true })).toBeVisible();
    });
  });

  test(`/pm-plans with a PM plan import's result open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/pm-plans', colourScheme, async (opened) => {
      await choosePmPlanWorkbook(opened, pmPlanImportReport([]));
      const dialog = opened.getByRole('dialog', { name: 'بارگذاری برنامه PM از اکسل' });
      await dialog.getByRole('button', { name: 'تایید', exact: true }).click();
      await expect(dialog.getByRole('button', { name: 'بستن', exact: true })).toBeVisible();
    });
  });
}

/**
 * A bulk import's details in `/audit-log` (issue #74): its lines as sentences and, for the seeded
 * System Admin, «برگرداندن» — pressed against a stubbed 409 `material-import-not-latest`, so the
 * dialog's alert is graded too. The list and changes stubs are overridden for this audit only.
 */
async function openRefusedMaterialImportReversion(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'جزئیات تغییرات import-1', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'جزئیات تغییرات بارگذاری گروهی' });
  await expect(dialog.getByRole('list', { name: 'تغییرات بارگذاری گروهی' })).toBeVisible();
  await dialog.getByRole('button', { name: 'برگرداندن', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
}

async function stubMaterialImportEntry(page: Page): Promise<void> {
  await page.route('**/api/audit-log', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: '9',
            occurredAt: '2026-10-29T09:45:00.000Z',
            actorName: 'کاربر نمونه',
            recordType: 'MaterialImport',
            recordId: 'import-1',
            action: 'Imported',
          },
        ],
        total: 1,
      },
    }),
  );
  await page.route('**/api/audit-log/*/changes', (route) =>
    route.fulfill({
      json: {
        changes: [
          { field: 'importedMaterial:A-1', previousValue: '', newValue: 'آلومینیوم' },
          { field: 'materialCode:مسی', previousValue: 'M-101', newValue: 'M-201' },
          { field: 'materialName:B-1', previousValue: 'برنج', newValue: 'برنج زرد' },
        ],
      },
    }),
  );
  await page.route('**/api/materials/imports/*/reversion', (route) =>
    route.fulfill({
      status: 409,
      contentType: 'application/problem+json',
      json: {
        type: 'https://my-api-doc.dev/problems/material-import-not-latest',
        title: 'Material Import Not Latest',
        status: 409,
      },
    }),
  );
}

for (const colourScheme of colourSchemes) {
  test(`/audit-log with a bulk import's refused reversion open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubMaterialImportEntry(page);
    await auditRoute(page, '/audit-log', colourScheme, openRefusedMaterialImportReversion);
  });
}

/** The pages that host «بازه زمانی»'s dialog and open without a time; `/qc-executions` opens on one. */
const TIME_FILTER_ROUTES = [
  '/audit-log',
  '/boms',
  '/boms/dashboard',
  '/qc-equipment/e1',
  '/pm-plans/e1',
];

async function openTimeFilter(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'فیلتر بازه زمانی', exact: true }).click();
  return page.getByRole('dialog', { name: 'فیلتر بازه زمانی' });
}

/** The same dialog on whatever `answer` the shift calendar gives. */
async function openTimeFilterAnswered(
  page: Page,
  answer: Parameters<Route['fulfill']>[0],
): Promise<Locator> {
  await page.route(
    (url) => url.pathname === '/api/shift-calendar/days',
    (route) => route.fulfill(answer),
  );
  return openTimeFilter(page);
}

/** «بازه زمانی»'s dialog, which any page can host, and what it leaves on the page that does. */
const TIME_FILTER_STATES: Readonly<Record<string, (page: Page) => Promise<void>>> = {
  'with shifts chosen': async (page) => {
    const dialog = await openTimeFilter(page);
    await dialog.getByRole('button', { name: 'فقط صبح', exact: true }).click();
    await expect(dialog.getByRole('option', { selected: true })).toHaveCount(3);
  },
  // Then a preset that means no shift, so its notice is graded too: «اعمال» takes one away.
  'refused with nothing chosen': async (page) => {
    const dialog = await openTimeFilter(page);
    await expect(dialog.getByRole('listbox')).toHaveCount(3);
    await dialog.getByRole('button', { name: 'اعمال', exact: true }).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await dialog.getByRole('button', { name: 'شیفت جاری', exact: true }).click();
    await expect(dialog.getByText('برای این بازه شیفتی تعریف نشده است.')).toBeVisible();
  },
  'on days without shifts': async (page) => {
    const dialog = await openTimeFilterAnswered(page, { json: [] });
    await expect(dialog.getByText('برای این بازه شیفتی تعریف نشده است.')).toBeVisible();
  },
  'on days that can’t be read': async (page) => {
    const dialog = await openTimeFilterAnswered(page, { status: 503, json: {} });
    await expect(dialog.getByRole('alert')).toBeVisible();
  },
  'on a free range': async (page) => {
    const dialog = await openTimeFilter(page);
    await dialog.getByRole('radio', { name: 'بازهٔ دلخواه', exact: true }).click();
    await expect(dialog.getByLabel('از تاریخ', { exact: true })).toBeVisible();
  },
  // The stub answers any range with the same three days, so an emptied range is what leaves the
  // shifts chosen on them without a row.
  'with shifts chosen on other days': async (page) => {
    const dialog = await openTimeFilter(page);
    await dialog.getByRole('button', { name: 'فقط صبح', exact: true }).click();
    await expect(dialog.getByRole('option', { selected: true })).toHaveCount(3);
    await dialog.getByRole('textbox', { name: 'از روز', exact: true }).press('Delete');
    const others = dialog.getByRole('group', { name: 'انتخاب‌شده در روزهای دیگر:', exact: true });
    await expect(others.getByRole('button', { name: /^حذف «صبح/ })).toHaveCount(3);
  },
  // The button's count and the chip.
  applied: async (page) => {
    const dialog = await openTimeFilter(page);
    await dialog.getByRole('button', { name: 'فقط صبح', exact: true }).click();
    await dialog.getByRole('button', { name: 'اعمال', exact: true }).click();
    await expect(page.getByRole('button', { name: /^حذف فیلتر بازه زمانی: صبح/ })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'فیلتر بازه زمانی، ۳ مقدار انتخاب شده' }),
    ).toBeVisible();
  },
};

for (const route of TIME_FILTER_ROUTES) {
  for (const [state, reachState] of Object.entries(TIME_FILTER_STATES)) {
    for (const colourScheme of colourSchemes) {
      test(`${route}'s time filter ${state} has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
        page,
      }) => {
        await seedAuthenticatedPage(page);
        await auditRoute(page, route, colourScheme, reachState);
      });
    }
  }
}

/** The day of the shifts the dashboard's stub answers with: the dialog drops those a shown day lacks. */
async function stubDashboardShiftDay(page: Page): Promise<void> {
  const night = {
    name: 'شب',
    from: '18:00',
    to: '06:00',
    startsAt: '2026-09-23T14:30:00.000Z',
    endsAt: '2026-09-24T02:30:00.000Z',
    closedGap: false,
  };
  const morning = {
    name: 'صبح',
    from: '06:00',
    to: '18:00',
    startsAt: '2026-09-23T02:30:00.000Z',
    endsAt: night.startsAt,
    closedGap: false,
  };
  await page.route(
    (url) => url.pathname === '/api/shift-calendar/days',
    (route) =>
      route.fulfill({
        json: [
          {
            date: '1405/07/01',
            startsAt: morning.startsAt,
            endsAt: night.endsAt,
            programName: 'برنامه هفتگی',
            corrected: false,
            segments: [morning, night],
          },
        ],
      }),
  );
}

/** The inspection dashboard's dialog opens on the shifts the server chose, and refuses one bound. */
const DASHBOARD_TIME_FILTER_STATES: Readonly<Record<string, (dialog: Locator) => Promise<void>>> = {
  'on the shifts it opened with': async (dialog) => {
    await expect(dialog.getByRole('option', { selected: true })).toHaveCount(2);
  },
  'refused with one bound': async (dialog) => {
    await dialog.getByRole('radio', { name: 'بازهٔ دلخواه', exact: true }).click();
    await dialog.getByRole('button', { name: 'اکنون برای آغاز بازه', exact: true }).click();
    await dialog.getByRole('button', { name: 'اعمال', exact: true }).click();
    await expect(dialog.getByText('پایان بازه را انتخاب کنید.')).toBeVisible();
  },
};

for (const [state, reachState] of Object.entries(DASHBOARD_TIME_FILTER_STATES)) {
  for (const colourScheme of colourSchemes) {
    test(`/qc-executions' time filter ${state} has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await stubDashboardShiftDay(page);
      await auditRoute(page, '/qc-executions', colourScheme, async (opened) => {
        await opened
          .getByRole('button', { name: 'فیلتر بازه زمانی، ۲ مقدار انتخاب شده', exact: true })
          .click();
        await reachState(opened.getByRole('dialog', { name: 'فیلتر بازه زمانی' }));
      });
    });
  }
}

/** The shift calendar, whichever days are asked for: a corrected day with a closed gap, the running
 * shift's day, and a date cut in two. No preset means any shift. */
async function stubShifts(page: Page): Promise<void> {
  const morning = { name: 'صبح', from: '06:00', to: '18:00' };
  const night = { name: 'شب', from: '18:00', to: '06:00' };
  const running = {
    ...night,
    startsAt: '2027-01-06T14:30:00.000Z',
    endsAt: '2027-01-07T02:30:00.000Z',
  };
  const program = {
    name: 'برنامه هفتگی',
    kind: 'repeating',
    startsAt: '2027-01-02T02:30:00.000Z',
    cycleDays: 1,
    days: [{ shifts: [morning, night] }],
  };
  await page.route('**/api/shift-programs', (route) =>
    route.fulfill({
      json: [
        { ...program, id: 'sp-1', status: 'ended' },
        { ...program, id: 'sp-2', status: 'running' },
        {
          ...program,
          id: 'sp-3',
          name: 'برنامه تعمیرات سالانه',
          kind: 'one_time',
          startsAt: running.endsAt,
          status: 'not_started',
          days: [{ shifts: [morning, { ...night, name: 'شیفت اضافه کاری' }] }],
        },
      ],
    }),
  );
  await page.route('**/api/shift-calendar/current', (route) =>
    route.fulfill({ json: { date: '1405/10/16', ...running } }),
  );
  await page.route(
    (url) => url.pathname === '/api/shift-calendar/recent-shifts',
    (route) => route.fulfill({ json: [] }),
  );
  await page.route(
    (url) => url.pathname === '/api/shift-calendar/days',
    (route) =>
      route.fulfill({
        json: [
          {
            date: '1405/10/15',
            startsAt: '2027-01-05T02:30:00.000Z',
            endsAt: '2027-01-06T02:30:00.000Z',
            programName: 'برنامه هفتگی',
            corrected: true,
            segments: [
              {
                ...morning,
                startsAt: '2027-01-05T02:30:00.000Z',
                endsAt: '2027-01-05T14:30:00.000Z',
                closedGap: false,
              },
              {
                name: 'تعطیل',
                from: '18:00',
                to: '06:00',
                startsAt: '2027-01-05T14:30:00.000Z',
                endsAt: '2027-01-06T02:30:00.000Z',
                closedGap: true,
              },
            ],
          },
          {
            date: '1405/10/16',
            startsAt: '2027-01-06T02:30:00.000Z',
            endsAt: '2027-01-07T02:30:00.000Z',
            programName: 'برنامه هفتگی',
            corrected: false,
            segments: [
              {
                ...morning,
                startsAt: '2027-01-06T02:30:00.000Z',
                endsAt: '2027-01-06T14:30:00.000Z',
                closedGap: false,
              },
              { ...running, closedGap: false },
            ],
          },
          // Two shift days on one date: a program that starts at 14:00 cut the first short.
          {
            date: '1405/10/17',
            startsAt: '2027-01-07T02:30:00.000Z',
            endsAt: '2027-01-07T10:30:00.000Z',
            programName: 'برنامه هفتگی',
            corrected: false,
            segments: [
              {
                name: 'صبح',
                from: '06:00',
                to: '14:00',
                startsAt: '2027-01-07T02:30:00.000Z',
                endsAt: '2027-01-07T10:30:00.000Z',
                closedGap: false,
              },
            ],
          },
          {
            date: '1405/10/17',
            startsAt: '2027-01-07T10:30:00.000Z',
            endsAt: '2027-01-08T10:30:00.000Z',
            programName: 'برنامه تعمیرات سالانه',
            corrected: true,
            segments: [
              {
                name: 'شیفت اضافه کاری',
                from: '14:00',
                to: '14:00',
                startsAt: '2027-01-07T10:30:00.000Z',
                endsAt: '2027-01-08T10:30:00.000Z',
                closedGap: false,
              },
            ],
          },
        ],
      }),
  );
}

/** The program dialog on an edit, a named shift among its rows, refused for what a row lacks. */
async function openRefusedShiftProgram(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'ویرایش برنامه تعمیرات سالانه', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'ویرایش برنامه شیفت' });
  await dialog.getByRole('button', { name: 'افزودن شیفت', exact: true }).click();
  await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
  await expect(dialog.getByText('نام شیفت را انتخاب کنید.')).toBeVisible();
}

async function openShiftDayCorrection(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'اصلاح شیفت‌های این روز ۱۴۰۵/۱۰/۱۵' }).click();
  await expect(page.getByRole('dialog', { name: 'اصلاح شیفت‌های روز' })).toBeVisible();
}

async function openShiftProgramCancellation(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'لغو برنامه تعمیرات سالانه', exact: true }).click();
  await expect(page.getByRole('button', { name: 'لغو برنامه', exact: true })).toBeVisible();
}

/** The API's refusal of a program, in the dialog's alert. */
async function openShiftProgramRefusedByTheApi(page: Page): Promise<void> {
  await refuse(page, '**/api/shift-programs/sp-3', {
    type: `${PROBLEMS}/shifts-overlap`,
    dayIndex: 1,
    first: 'صبح',
    second: 'شیفت اضافه کاری',
  });
  await page.getByRole('button', { name: 'ویرایش برنامه تعمیرات سالانه', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'ویرایش برنامه شیفت' });
  await dialog.getByRole('button', { name: 'ثبت', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeFocused();
}

/** The first program: a date and time for its start, since no shift is running. */
async function openFirstShiftProgram(page: Page): Promise<void> {
  await page.route('**/api/shift-calendar/current', (route) => route.fulfill({ json: null }));
  await page.getByRole('button', { name: 'تعریف برنامه جدید', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('ساعت آغاز', { exact: true })).toBeVisible();
}

/**
 * Thirty equipment due today (or `count`), which make `/pm-schedule/daily` several screens long. Call
 * it after `seedAuthenticatedPage`, so this stub answers: Playwright consults routes newest first.
 */
async function stubLongDailyList(page: Page, count = 30): Promise<void> {
  await page.route('**/api/pm-schedule/daily', (route) =>
    route.fulfill({
      json: Array.from({ length: count }, (_, index) => ({
        equipmentId: `long-${index + 1}`,
        equipmentName: `اکسترودر ${index + 1}`,
        planItemId: `p-${index + 1}`,
        activityId: 'a1',
        activityName: 'تعویض روغن',
        activitySpecialty: 'mechanical',
        dueDate: '2026-10-23',
        status: 'due',
        daysOverdue: 0,
      })),
    }),
  );
}

/** Issue #171: only a phone's top bar tucks away; on a desktop it scrolls with the page as before. */
test('the top bar does not tuck at 1280px', async ({ page }) => {
  await seedAuthenticatedPage(page);
  await stubLongDailyList(page);
  await page.goto('/pm-schedule/daily');
  await expect(page.locator('mat-expansion-panel').first()).toBeVisible();
  await waitForRenderToSettle(page);

  await page.evaluate(() => window.scrollBy(0, 1500));
  await waitForRenderToSettle(page);

  expect(
    await page.evaluate(() => document.documentElement.scrollTop),
    'the page did not scroll',
  ).toBeGreaterThan(100);
  await expect(page.locator('mat-toolbar')).not.toHaveClass(/toolbar--tucked/);
});

/**
 * Issue #173: on a wide screen the top bar is sticky and the pinned drawer is fixed under it, so only
 * the page between them scrolls (`app-shell.scss`); the document is still the scroller. Over a daily
 * list of sixty equipment — longer than the phone tests' thirty, so a 1280×720 window is sure to pass
 * one screen and show «بازگشت به بالا» — scrolled to its end: the bar, the account button, the
 * menu and «بازگشت به بالا» are in view and hit at their centres, and a click on the account button
 * or a menu entry does not scroll the page (before this, Playwright had to scroll back to the top to
 * reach them). A menu taller than the window scrolls on its own; Tab backwards leaves the control
 * below the bar (`scroll-padding-block-start`), focus on the bar's own controls moves nothing
 * (`scroll-margin-block-start` cancels the padding for them), and the menu still closes.
 */
test.describe('on a wide screen, the top bar and menu stay in place', () => {
  const desktop = { width: 1280, height: 720 };
  test.use({ viewport: desktop });

  const accountButton = (page: Page) => page.getByRole('button', { name: /^حساب کاربری/ });
  const drawerNav = (page: Page) => page.getByRole('navigation', { name: 'بخش های سامانه' });
  const documentScrollTop = (page: Page) => page.evaluate(() => document.documentElement.scrollTop);
  const hitAtCentre = (locator: Locator) =>
    locator.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return box.top >= 0 && box.bottom <= window.innerHeight && element.contains(hit);
    });

  async function openLongDailyList(page: Page): Promise<void> {
    await page.goto('/pm-schedule/daily');
    await expect(page.locator('mat-expansion-panel').first()).toBeVisible();
    await waitForRenderToSettle(page);
  }

  async function scrollToEnd(page: Page): Promise<void> {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(backToTop(page)).toBeVisible();
    // The back-to-top bar's spacer has just lengthened the page: go to its new end.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await waitForRenderToSettle(page);
    expect(await documentScrollTop(page), 'the page did not scroll').toBeGreaterThan(
      desktop.height,
    );
  }

  for (const colourScheme of colourSchemes) {
    test(`the bar and the menu stay in view at the end of a long page (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await stubLongDailyList(page, 60);
      await auditRoute(page, '/pm-schedule/daily', colourScheme, async (opened) => {
        await expect(opened.locator('mat-expansion-panel').first()).toBeVisible();
        await scrollToEnd(opened);
      });

      const bar = await boxOf(page.locator('mat-toolbar'));
      expect(Math.abs(bar.top), 'the bar left the top of the screen').toBeLessThanOrEqual(1);
      expect(await hitAtCentre(accountButton(page)), 'the account button is covered').toBe(true);

      const drawer = await boxOf(page.locator('mat-sidenav'));
      const nav = await boxOf(drawerNav(page));
      expect(drawer.top, 'the menu does not hang from the bar').toBeGreaterThanOrEqual(
        bar.bottom - 1,
      );
      expect(drawer.top, 'the menu runs under the bar').toBeLessThanOrEqual(bar.bottom + 1);
      expect(nav.top, 'the menu’s navigation is under the bar').toBeGreaterThanOrEqual(
        bar.bottom - 1,
      );
      expect(drawer.bottom, 'the menu runs past the screen').toBeLessThanOrEqual(
        desktop.height + 1,
      );
      expect(
        await hitAtCentre(drawerNav(page).getByRole('button').first()),
        'the menu’s first entry is out of view',
      ).toBe(true);

      expect(await hitAtCentre(backToTop(page)), '«بازگشت به بالا» is covered').toBe(true);
      await backToTop(page).click();
      await expect.poll(() => documentScrollTop(page)).toBe(0);
    });
  }

  test('a menu entry and log-out work from the bottom of the page', async ({ page }) => {
    await seedAuthenticatedPage(page);
    await stubLongDailyList(page, 60);
    await openLongDailyList(page);
    await scrollToEnd(page);
    const end = await documentScrollTop(page);

    await accountButton(page).click();
    const logOut = page.getByRole('menuitem', { name: 'خروج از سیستم' });
    await expect(logOut).toBeVisible();
    // Polled: for its 120ms enter animation Material gives the menu panel `pointer-events: none`
    // (`mat-menu-panel-animating`), so until it ends `elementFromPoint` sees through it to the page.
    await expect
      .poll(() => hitAtCentre(logOut), { message: '«خروج از سیستم» is covered' })
      .toBe(true);
    // Not clicked: logging out is the unit tests' business. Closing hands focus back to the button.
    await page.keyboard.press('Escape');
    await expect(logOut).toBeHidden();
    await expect(accountButton(page)).toBeFocused();
    expect(await documentScrollTop(page), 'the account menu scrolled the page').toBe(end);

    await drawerNav(page).getByRole('button', { name: 'اطلاعات پایه', exact: true }).click();
    expect(await documentScrollTop(page), 'opening a category scrolled the page').toBe(end);
    await drawerNav(page).getByRole('link', { name: 'فعالیت های PM', exact: true }).click();
    await expect(page).toHaveURL(/\/maintenance-activities$/);
  });

  test('the menu scrolls on its own when it is taller than the window', async ({ page }) => {
    const short = { width: desktop.width, height: 480 };
    await page.setViewportSize(short);
    await seedAuthenticatedPage(page);
    await stubLongDailyList(page, 60);
    await openLongDailyList(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await waitForRenderToSettle(page);
    const scrolled = await documentScrollTop(page);
    expect(scrolled, 'the page did not scroll').toBeGreaterThan(0);

    await openWholeDrawer(page);
    const menuScroll = () =>
      page.locator('mat-sidenav').evaluate((drawer) => {
        const scroller = [drawer, ...drawer.querySelectorAll<HTMLElement>('*')].find(
          (element) =>
            ['auto', 'scroll'].includes(getComputedStyle(element).overflowY) &&
            element.scrollHeight > element.clientHeight + 1,
        );
        return scroller === undefined ? null : scroller.scrollTop;
      });
    expect(await menuScroll(), 'nothing in the menu scrolls').not.toBeNull();

    const lastLink = drawerNav(page).getByRole('link').last();
    await lastLink.scrollIntoViewIfNeeded();
    expect(await hitAtCentre(lastLink), 'the menu’s last entry is out of reach').toBe(true);
    expect(await menuScroll(), 'the menu did not scroll').toBeGreaterThan(0);
    expect(await documentScrollTop(page), 'scrolling the menu scrolled the page').toBe(scrolled);
  });

  test('Tab backwards leaves the control below the bar, and the bar’s own controls take focus in place', async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubLongDailyList(page, 60);
    await openLongDailyList(page);
    await scrollToEnd(page);
    const end = await documentScrollTop(page);

    // Focus on the bar's own controls moves nothing: the sticky bar is already in view.
    await accountButton(page).focus();
    expect(await documentScrollTop(page), 'focusing the account button scrolled the page').toBe(
      end,
    );

    await backToTop(page).focus();
    let scrolledUp = false;
    for (let press = 0; press < 30 && !scrolledUp; press++) {
      await page.keyboard.press('Shift+Tab');
      scrolledUp = (await documentScrollTop(page)) < end - 1;
    }
    expect(scrolledUp, 'Tab backwards never scrolled the page up').toBe(true);
    const bar = await boxOf(page.locator('mat-toolbar'));
    await expect
      .poll(
        () => page.evaluate(() => document.activeElement?.getBoundingClientRect().top ?? -Infinity),
        { message: 'the focused control is under the bar' },
      )
      .toBeGreaterThanOrEqual(bar.bottom - 1);
  });

  test('closing the pinned menu while scrolled', async ({ page }) => {
    await seedAuthenticatedPage(page);
    await stubLongDailyList(page, 60);
    await openLongDailyList(page);
    await scrollToEnd(page);

    await page.getByRole('button', { name: 'بستن منو', exact: true }).click();
    await expect(page.locator('mat-sidenav')).toBeHidden();
    const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth);
    await expect
      .poll(async () => (await boxOf(page.locator('main'))).width, {
        message: 'the page did not take the menu’s width',
      })
      .toBeGreaterThanOrEqual(viewportWidth - 1);
  });
});

/**
 * Issue #182: on a wide screen a list's bar (title, count, search, filters) stays right under the app
 * bar once the list has scrolled past it, and the page's own actions ride in the same band
 * (`ui/list-bar-stickiness/`). Everything is one element `fixed` where it is in the DOM, so what has
 * to be proven is geometry: nothing covers anything, nothing hangs over the rows, nothing jumps, and
 * every control answers at its own centre.
 */
test.describe('on a wide screen, a list’s bar and the page’s actions stay in reach', () => {
  const desktop = { width: 1280, height: 720 };
  const APP_BAR = 56;
  test.use({ viewport: desktop });

  const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
  const stuckBar = (page: Page) => page.locator('.data-sheet--bar-stuck .data-sheet__bar');
  const scrollTop = (page: Page) => page.evaluate(() => document.documentElement.scrollTop);

  /** Fifty rows, the API's largest page: call it after `seedAuthenticatedPage`. */
  async function stubLongBoms(page: Page): Promise<void> {
    await page.route('**/api/boms/report', (route) =>
      route.fulfill({
        json: {
          items: Array.from({ length: 50 }, (_, index) => ({
            id: `long-${index + 1}`,
            orderNumber: `SO-${1000 + index}`,
            trackingNumber: `TN-${5000 + index}`,
            registeredAt: '2026-06-22T04:00:00.000Z',
            registeredBy: 'کاربر نمونه',
            miCode: '1234',
            brand: 'برند نمونه',
            productName: 'محصول نمونه',
            approvalStatus: 'rejected',
            reviewedBy: 'کاربر نمونه',
            managementNote: null,
            resamplable: true,
          })),
          total: 50,
        },
      }),
    );
  }

  async function open(page: Page, route: string): Promise<void> {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(route);
    await expect(page.locator('main app-data-sheet').first()).toBeVisible();
    await waitForRenderToSettle(page);
  }

  async function scrollTo(page: Page, top: number): Promise<void> {
    await page.evaluate((to) => window.scrollTo(0, to), top);
    await waitForRenderToSettle(page);
  }

  async function scrollToEnd(page: Page): Promise<void> {
    await scrollTo(page, 1_000_000);
    // The back-to-top bar's spacer has just lengthened the page: go to its new end.
    await scrollTo(page, 1_000_000);
    expect(await scrollTop(page), 'the page did not scroll').toBeGreaterThan(desktop.height);
  }

  async function expectHitAtCentre(locator: Locator, what: string): Promise<void> {
    // Polled: a button's ripple or a closing overlay may lie over it for a few frames.
    await expect
      .poll(
        () =>
          locator.evaluate((element) => {
            const box = element.getBoundingClientRect();
            const hit = document.elementFromPoint(
              box.left + box.width / 2,
              box.top + box.height / 2,
            );
            return element.contains(hit);
          }),
        { message: `${what} is covered or out of view` },
      )
      .toBe(true);
  }

  /** Makes the sheet several screens long, whatever its page's stub holds. */
  async function lengthenSheet(page: Page, index = 0): Promise<void> {
    await page
      .locator('main app-data-sheet .data-sheet__body')
      .nth(index)
      .evaluate((body) => {
        const filler = document.createElement('div');
        filler.style.blockSize = '3000px';
        body.append(filler);
      });
    await waitForRenderToSettle(page);
  }

  /** Everything that must hold of the band, whatever the page and the width; `[]` when it does. */
  async function bandDefects(page: Page): Promise<string[]> {
    return page.evaluate((appBar) => {
      const defects: string[] = [];
      const stuck = document.querySelectorAll('.data-sheet--bar-stuck');
      if (stuck.length !== 1) {
        return [`${stuck.length} bars are stuck`];
      }
      const section = stuck[0].querySelector('.data-sheet') as HTMLElement;
      const bar = stuck[0].querySelector('.data-sheet__bar') as HTMLElement;
      const frame = section.getBoundingClientRect();
      const band = bar.getBoundingClientRect();
      const text = (element: Element) =>
        `«${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim()}»`;

      if (Math.abs(band.top - appBar) > 1) defects.push(`the bar is at ${band.top}`);
      if (Math.abs(band.left - frame.left) > 1.5 || Math.abs(band.right - frame.right) > 1.5) {
        defects.push(
          `the bar spans ${band.left}–${band.right}, its sheet ${frame.left}–${frame.right}`,
        );
      }
      if (band.height > window.innerHeight / 2) defects.push(`the band is ${band.height}px tall`);
      const padded = Number.parseFloat(
        document.documentElement.style.getPropertyValue('--cablan-stuck-band-height'),
      );
      if (Math.abs(padded - band.height) > 1) {
        defects.push(`the scroll padding counts ${padded}px for a band of ${band.height}px`);
      }

      const controls = 'button, input, select, a[href], [role="combobox"]';
      const shown = (element: Element) => element.getClientRects().length > 0;
      const actions = document.querySelector('.page-header__actions') as HTMLElement | null;
      const raised = Array.from(actions?.querySelectorAll(`${controls}, p`) ?? []).filter(shown);
      const own = [bar.querySelector('h2') as Element, ...bar.querySelectorAll(controls)].filter(
        shown,
      );
      for (const element of raised) {
        const box = element.getBoundingClientRect();
        if (box.top < band.top || box.bottom > band.bottom + 0.5) {
          defects.push(`${text(element)} hangs out of the band`);
        }
        if (box.left < band.left || box.right > band.right) {
          defects.push(`${text(element)} runs past the band`);
        }
        for (const other of own) {
          const its = other.getBoundingClientRect();
          if (
            box.left < its.right - 0.5 &&
            its.left < box.right - 0.5 &&
            box.top < its.bottom - 0.5 &&
            its.top < box.bottom - 0.5
          ) {
            defects.push(`${text(element)} lies over ${text(other)}`);
          }
        }
      }
      for (const element of [...raised, ...own]) {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        // A field's floating label or an icon may take the point: they belong to the same field.
        const field = element.closest('mat-form-field') ?? element;
        if (!field.contains(hit)) defects.push(`${text(element)} is covered`);
      }
      return defects;
    }, APP_BAR);
  }

  for (const colourScheme of colourSchemes) {
    test(`/boms at the end of its list keeps its bar and its actions (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await stubLongBoms(page);
      await auditRoute(page, '/boms', colourScheme, async (opened) => {
        await expect(opened.locator('tbody tr').nth(49)).toBeVisible();
        await scrollToEnd(opened);
      });

      expect(await bandDefects(page)).toEqual([]);
      await expectHitAtCentre(
        page.getByRole('heading', { name: 'فهرست آنالیزها', exact: true }),
        'the list’s title',
      );
      await expectHitAtCentre(
        stuckBar(page).getByRole('button', { name: 'شماره سفارش' }),
        'a filter',
      );
      await expectHitAtCentre(page.getByRole('button', { name: 'خروجی اکسل' }), 'the export');
      const register = button(page, 'افزودن آنالیز روزانه');
      await expectHitAtCentre(register, '«افزودن آنالیز روزانه»');
      await expectHitAtCentre(
        stuckBar(page).getByRole('button', { name: 'فیلتر بازه زمانی', exact: true }),
        'the last filter',
      );

      // Off the page's very end, which a dialog moves whatever has the focus: it hides the
      // back-to-top bar and the room that bar keeps.
      await scrollTo(page, (await scrollTop(page)) - 300);
      const before = await scrollTop(page);
      await register.click();
      const dialog = page.getByRole('dialog', { name: 'ثبت آنالیز روزانه جدید' });
      await expect(dialog).toBeVisible();
      await expect
        .poll(() => dialog.evaluate((it) => it.contains(document.activeElement)))
        .toBe(true);
      const box = await boxOf(stuckBar(page));
      const onTop = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('main') === null,
        [box.left + box.width / 2, box.top + 5] as const,
      );
      expect(onTop, 'the band shows over the dialog’s backdrop').toBe(true);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(register).toBeFocused();
      expect(await scrollTop(page), 'handing focus back scrolled the page').toBe(before);
    });
  }

  test('nothing is out of its place at the top of the page', async ({ page }) => {
    await seedAuthenticatedPage(page);
    await stubLongBoms(page);
    await open(page, '/boms');
    const heights = () =>
      page.evaluate(() =>
        ['.data-sheet', '.page-header'].map(
          (selector) => document.querySelector(selector)!.getBoundingClientRect().height,
        ),
      );
    const boxes = async () => [
      await boxOf(page.locator('.data-sheet__bar')),
      await boxOf(button(page, 'افزودن آنالیز روزانه')),
    ];

    const [atTop, heightsAtTop] = [await boxes(), await heights()];
    await expect(page.locator('.data-sheet__bar')).toHaveCSS('position', 'static');
    await expect(page.locator('.page-header__actions')).toHaveCSS('position', 'static');
    const header = await boxOf(page.locator('.page-header'));
    expect(atTop[1].top).toBeGreaterThanOrEqual(header.top);
    expect(atTop[1].bottom).toBeLessThanOrEqual(header.bottom);

    await scrollTo(page, 1500);
    expect(await bandDefects(page)).toEqual([]);
    const heightsStuck = await heights();
    for (const [index, height] of heightsAtTop.entries()) {
      expect(Math.abs(heightsStuck[index] - height), 'sticking moved the rows').toBeLessThanOrEqual(
        1,
      );
    }

    await scrollTo(page, 0);
    await expect(page.locator('.data-sheet--bar-stuck, .page-header--actions-raised')).toHaveCount(
      0,
    );
    expect(await boxes()).toEqual(atTop);
  });

  /*
   * Every width from the narrowest computer up, on the pages with the most to fit: `/boms` has nine
   * filters and the widest actions, `/materials` a hidden file input among its own.
   */
  for (const width of [960, 1100, 1280, 1600]) {
    for (const route of [
      '/boms',
      '/standard-boms',
      '/orders',
      '/materials',
      '/products',
      '/product-classification',
      '/audit-log',
      '/finance/proformas',
      '/finance/cheques',
      '/finance/receipt-triage',
      '/users',
    ]) {
      test(`${route} fits its actions and its bar in the band at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 720 });
        await seedAuthenticatedPage(page);
        await open(page, route);
        const sheets = page.locator('main app-data-sheet');
        await lengthenSheet(page, (await sheets.count()) - 1);
        const top = (await boxOf(sheets.last())).top;
        await scrollTo(page, top + 600);
        expect(await bandDefects(page)).toEqual([]);
      });
    }
  }

  test('/orders keeps its search and «تعریف سفارش», and the search still works', async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await open(page, '/orders');
    await lengthenSheet(page);
    await scrollTo(page, 1500);

    const search = page.getByLabel('جست‌وجوی سفارش');
    // The field, not the input: at rest its label lies over the input's centre, and is part of it.
    await expectHitAtCentre(
      stuckBar(page).locator('mat-form-field').filter({ has: search }),
      '«جست‌وجوی سفارش»',
    );
    await expectHitAtCentre(button(page, 'تعریف سفارش'), '«تعریف سفارش»');
    await search.focus();
    expect(await scrollTop(page), 'focusing the search scrolled the page').toBe(1500);
    await search.pressSequentially('SO-9999');
    await expect(page.locator('.data-sheet__count')).toHaveText('۱ نتیجه');
    expect(await bandDefects(page)).toEqual([]);
  });

  test('of several lists on a page, only the one being read keeps its bar', async ({ page }) => {
    await seedAuthenticatedPage(page);
    await open(page, ACCOUNT_ROUTE);
    await lengthenSheet(page, 1);
    const sheets = page.locator('main app-data-sheet');
    const second = await boxOf(sheets.nth(1));

    await scrollTo(page, second.top - 100);
    await expect(sheets.nth(1)).not.toHaveClass(/data-sheet--bar-stuck/);

    await scrollTo(page, second.top + 400);
    await expect(sheets.nth(1)).toHaveClass(/data-sheet--bar-stuck/);
    await expect(sheets.nth(0)).not.toHaveClass(/data-sheet--bar-stuck/);
    expect(await bandDefects(page)).toEqual([]);
  });

  test('a list inside a tab keeps its bar, aligned with its sheet', async ({ page }) => {
    await seedAuthenticatedPage(page);
    await open(page, '/pm-plans/e1');
    for (const tab of ['سابقه PM', 'برنامه PM']) {
      await scrollTo(page, 0);
      await openFolderTab(page, tab);
      await waitForRenderToSettle(page);
      await lengthenSheet(page);
      await scrollTo(page, 1500);
      expect(await bandDefects(page), tab).toEqual([]);
    }
  });

  test('Tab backwards leaves a row’s control below the band', async ({ page }) => {
    await seedAuthenticatedPage(page);
    await stubLongBoms(page);
    await open(page, '/boms');
    await scrollTo(page, 1500);
    const start = await scrollTop(page);
    const rowButtons = page.locator('tbody tr button');
    const firstClear = await rowButtons.evaluateAll((found) =>
      found.findIndex((element) => element.getBoundingClientRect().top > 300),
    );
    await rowButtons.nth(firstClear).focus();

    let scrolledUp = false;
    for (let press = 0; press < 40 && !scrolledUp; press++) {
      await page.keyboard.press('Shift+Tab');
      scrolledUp = (await scrollTop(page)) < start - 1;
    }
    expect(scrolledUp, 'Tab backwards never scrolled the page up').toBe(true);
    const band = await boxOf(stuckBar(page));
    await expect
      .poll(() => page.evaluate(() => document.activeElement!.getBoundingClientRect().top), {
        message: 'the focused control is under the band',
      })
      .toBeGreaterThanOrEqual(band.bottom - 1);
  });

  test('the band follows its sheet when the menu closes or the window is resized', async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await stubLongBoms(page);
    await open(page, '/boms');
    await scrollTo(page, 1500);

    const roomKept = () =>
      page.evaluate(() => {
        const section = document.querySelector('.data-sheet') as HTMLElement;
        return Number.parseFloat(getComputedStyle(section).paddingBlockStart);
      });
    /** The bar's height in place, at the width the page has now. */
    const naturalHeight = async () => {
      const at = await scrollTop(page);
      await scrollTo(page, 0);
      const { height } = await boxOf(page.locator('.data-sheet__bar'));
      await scrollTo(page, at);
      return height;
    };

    await button(page, 'بستن منو').click();
    await expect(page.locator('mat-sidenav')).toBeHidden();
    await waitForRenderToSettle(page);
    expect(await bandDefects(page), 'menu closed').toEqual([]);
    expect(await roomKept()).toBeCloseTo(await naturalHeight(), 0);

    for (const width of [1000, 1600, 1280]) {
      await page.setViewportSize({ width, height: 720 });
      await waitForRenderToSettle(page);
      expect(await bandDefects(page), `${width}px`).toEqual([]);
      const kept = await roomKept();
      expect(kept, `the room kept at ${width}px`).toBeCloseTo(await naturalHeight(), 0);
    }

    // Settled means settled: with nothing happening, nothing is switched back and forth.
    const changes = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let count = 0;
          const observer = new MutationObserver((records) => (count += records.length));
          observer.observe(document.querySelector('main')!, { subtree: true, attributes: true });
          setTimeout(() => resolve(count), 500);
        }),
    );
    expect(changes, 'the band keeps switching').toBe(0);

    await page.setViewportSize({ width: 900, height: 720 });
    await expect(page.locator('.data-sheet--bar-stuck, .page-header--actions-raised')).toHaveCount(
      0,
    );
  });

  test('the next page starts without the band', async ({ page }) => {
    await seedAuthenticatedPage(page);
    await open(page, '/orders');
    await lengthenSheet(page);
    await scrollTo(page, 1500);
    await expect(stuckBar(page)).toBeVisible();

    await page.locator('mat-toolbar a.brand').click();
    await expect(page).toHaveURL(/\/$/);
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.style.getPropertyValue('--cablan-stuck-band-height'),
        ),
      )
      .toBe('');
  });

  test('on a phone nothing sticks', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await seedAuthenticatedPage(page);
    await stubLongBoms(page);
    await open(page, '/boms');
    await scrollTo(page, 3000);

    expect(await scrollTop(page)).toBeGreaterThan(2000);
    await expect(page.locator('.data-sheet--bar-stuck, .page-header--actions-raised')).toHaveCount(
      0,
    );
    await expect(page.locator('.data-sheet__bar')).toHaveCSS('position', 'static');
  });
});

/** Issue #163: the phone's cards never reach a desktop — there the list is still a table. */
test('stacked list stays a table on a desktop', async ({ page }) => {
  await seedAuthenticatedPage(page);
  await page.goto('/orders');
  await expect(page.locator('tbody tr').first()).toBeVisible();

  await expect(page.locator('thead th', { hasText: 'شماره سفارش' })).toBeVisible();
  expect(
    await page
      .locator('tbody tr')
      .first()
      .evaluate((row) => getComputedStyle(row).display),
  ).toBe('table-row');
});

/** Issue #166: the phone's arrow, tap hint, short description and pinned button never reach a
 * desktop — there `/orders` reads and sits as it did. */
test('orders list is unchanged on a desktop', async ({ page }) => {
  await seedAuthenticatedPage(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/orders');
  const firstRow = page.locator('tbody tr').first();
  await expect(firstRow).toBeVisible();
  await waitForRenderToSettle(page);

  await expect(page.locator('.order-chevron').first(), 'no arrow on a table row').toBeHidden();
  await expect(page.getByText(ORDERS_POINTER_HINT, { exact: true })).toBeVisible();
  await expect(page.getByText(ORDERS_TOUCH_HINT, { exact: true })).toBeHidden();
  expect(
    (await page.locator('p.page-header__description').innerText()).trim(),
    'the description reads in full',
  ).toBe(`${ORDERS_DESCRIPTION}${ORDERS_DESCRIPTION_DETAIL}`);

  const define = await boxOf(page.getByRole('button', { name: 'تعریف سفارش', exact: true }));
  const row = await boxOf(firstRow);
  expect(define.bottom, '«تعریف سفارش» stays in the header, above the list').toBeLessThan(row.top);
});

/**
 * Issue #181: a click anywhere on a row of the finance lists opens its record, through the row's one
 * link stretched over it — and only over it. Light only: contrast is graded by the route audits.
 */
const FINANCE_LISTS = [
  { route: '/finance/proformas', chevron: '.proforma-chevron', opens: '/finance/proformas/1' },
  { route: '/finance/invoices', chevron: '.invoice-chevron', opens: '/finance/invoices/inv-2' },
  {
    route: '/finance/customer-accounts',
    chevron: '.account-chevron',
    opens: '/finance/customer-accounts/02%2F1%2F001',
  },
] as const;

async function openFinanceList(page: Page, route: string): Promise<Locator> {
  await seedAuthenticatedPage(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(route);
  const row = page.locator('tbody tr').first();
  await expect(row).toBeVisible();
  await waitForRenderToSettle(page);
  await row.scrollIntoViewIfNeeded();
  return row;
}

/** Clicks the row at the end opposite its link: in RTL that is its left. */
async function clickFarEdge(page: Page, row: Locator): Promise<void> {
  const box = await boxOf(row);
  await page.mouse.click(box.left + 10, box.top + box.height / 2);
}

/** Where a click at each element's centre would lead: the link it hits, or `null` for none. */
async function linksHitAt(elements: Locator): Promise<(string | null)[]> {
  return elements.evaluateAll((found) =>
    found.map((element) => {
      element.scrollIntoView({ block: 'center' });
      const box = element.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return hit?.closest('a')?.getAttribute('href') ?? null;
    }),
  );
}

for (const { route, chevron, opens } of FINANCE_LISTS) {
  test(`finance list ${route}: a row opens from its far edge on a desktop, with no arrow`, async ({
    page,
  }) => {
    const row = await openFinanceList(page, route);
    await expect(page.locator(chevron)).not.toHaveCount(0);
    await expect(page.locator(chevron).first(), 'no arrow on a table row').toBeHidden();

    await clickFarEdge(page, row);

    await expect(page).toHaveURL((url) => url.pathname === opens);
  });
}

test('finance list /finance/proformas: a click on a status or warning pill opens its row', async ({
  page,
}) => {
  await openFinanceList(page, '/finance/proformas');
  for (const [index, opens] of ['/finance/proformas/1', '/finance/proformas/2'].entries()) {
    const pills = page
      .locator('tbody tr')
      .nth(index)
      .locator('app-proforma-status-badge, app-proforma-flag-tag');
    const hits = await linksHitAt(pills);
    expect(hits.length).toBeGreaterThan(1);
    expect(new Set(hits)).toEqual(new Set([opens]));
  }
});

test('finance list /finance/customer-accounts: the rows leave the search, header and paginator alone', async ({
  page,
}) => {
  await seedAuthenticatedPage(page);
  // After the seeded stub, so this one answers: enough accounts to be paged.
  await page.route('**/api/finance/customer-accounts', (route) =>
    route.fulfill({
      json: {
        items: Array.from({ length: 30 }, (_, index) => ({
          detailCode: `02/9/${String(index + 1).padStart(3, '0')}`,
          name: `مشتری ${index + 1}`,
          unallocated: 0,
          creditBalance: 0,
          firmOutstanding: 0,
          flags: [],
        })),
      },
    }),
  );

  for (const viewport of [{ width: 1280, height: 720 }, phone]) {
    await page.setViewportSize(viewport);
    await page.goto('/finance/customer-accounts');
    const search = page.getByRole('searchbox', { name: 'جستجوی نام یا کد تفصیلی', exact: true });
    await expect(search).toBeVisible();
    await waitForRenderToSettle(page);

    const others = page.locator(
      'input[type="search"], app-rows-paginator button:not(:disabled), app-data-sheet h2',
    );
    expect(await linksHitAt(others)).toEqual(Array(await others.count()).fill(null));
    if (viewport !== phone) {
      const headers = page.locator('thead th');
      expect(await linksHitAt(headers)).toEqual(Array(await headers.count()).fill(null));
    }

    // Narrowed, the one row left still opens from its far edge.
    await search.fill('۰۲/۹/۰۲۵');
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await clickFarEdge(page, page.locator('tbody tr'));
    await expect(page).toHaveURL(
      (url) => url.pathname === '/finance/customer-accounts/02%2F9%2F025',
    );
  }
});

/**
 * The same audit on a phone held upright (issue #41), plus the check the issue was about: nothing on
 * the page scrolls sideways.
 *
 * Below 40rem of sheet width every list table folds into labelled cards (`appStackedTable`,
 * `src/styles/_stacked-table.scss`), and the dashboard's analysis headers re-flow — layouts no
 * desktop-width run ever renders, so their markup and contrast are only graded here.
 *
 * Overflow is measured on **every** scroll container, not on the document: the app's scroller is
 * `mat-sidenav-content`, so a page wider than the screen leaves `document.documentElement`'s
 * `scrollWidth` equal to the viewport and would pass a document-only check while scrolling sideways
 * in the visitor's hand. That is exactly how issue #41 looked. An element counts when its own
 * `overflow-x` lets it scroll and its content is wider than its box; a 1px allowance absorbs
 * sub-pixel rounding.
 */
const phone = { width: 375, height: 812 };

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const scrollers = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('body *'))
      .filter((element) => {
        const overflowX = getComputedStyle(element).overflowX;
        return (
          (overflowX === 'auto' || overflowX === 'scroll') &&
          element.scrollWidth > element.clientWidth + 1
        );
      })
      .map(
        (element) =>
          `${element.tagName.toLowerCase()}.${Array.from(element.classList).join('.')} (${element.scrollWidth}px of content in ${element.clientWidth}px)`,
      ),
  );
  const documentOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );

  expect(scrollers, 'these scroll sideways at phone width').toEqual([]);
  expect(documentOverflow, 'the document is wider than the screen').toBeLessThanOrEqual(0);
}

test.describe('on a phone, portrait', () => {
  test.use({ viewport: phone, hasTouch: true });

  for (const route of publicRoutes) {
    for (const colourScheme of colourSchemes) {
      test(`${route} has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
        page,
      }) => {
        await auditRoute(page, route, colourScheme);
        await expectNoSidewaysScroll(page);
      });
    }
  }

  for (const route of authenticatedRoutes) {
    for (const colourScheme of colourSchemes) {
      test(`${route} has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
        page,
      }) => {
        await seedAuthenticatedPage(page);
        await auditRoute(page, route, colourScheme);
        await expectNoSidewaysScroll(page);
      });
    }
  }

  for (const colourScheme of colourSchemes) {
    test(`the specialty assignment dialog has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await stubUnassignedSpecialties(page);
      await auditRoute(page, '/', colourScheme, async (opened) => {
        await expect(
          opened.getByRole('heading', { name: 'تعیین تخصص فعالیت های قبلی', exact: true }),
        ).toBeVisible();
      });
      await expectNoSidewaysScroll(page);
    });
  }

  for (const route of TIME_FILTER_ROUTES) {
    for (const [state, reachState] of Object.entries(TIME_FILTER_STATES)) {
      for (const colourScheme of colourSchemes) {
        test(`${route}'s time filter ${state} has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
          page,
        }) => {
          await seedAuthenticatedPage(page);
          await auditRoute(page, route, colourScheme, reachState);
          await expectNoSidewaysScroll(page);
        });
      }
    }
  }

  for (const colourScheme of colourSchemes) {
    test(`/pm-schedule/daily with an equipment open has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/pm-schedule/daily', colourScheme, (opened) =>
        openDailyEquipment(opened, 'اکسترودر نمونه'),
      );
      await expectNoSidewaysScroll(page);
    });
  }

  for (const colourScheme of colourSchemes) {
    test(`/pm-schedule/daily's recording dialog refusing a row's operating hours has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await stubDailyOfScannedEquipment(page);
      await fakeCameraShowing(page, equipmentQrPayload(SCANNED_EQUIPMENT_ID));
      await auditRoute(page, '/pm-schedule/daily', colourScheme, tickInPmRecordingDialog);
      await expectNoSidewaysScroll(page);
    });
  }

  /**
   * Issue #161: the daily list's «اسکن QR تجهیز» is pinned like `/qc-inspection`'s. Thirty
   * equipment make the list several screens long; scrolled to its end, the audit grades the pinned
   * bar stacked on the back-to-top bar, the button must be hit at its own centre, and the last
   * equipment's header — a focusable row — must not be left under the two bars when it takes focus
   * (`scroll-padding-block-end` in `_pinned-actions.scss`).
   */
  for (const colourScheme of colourSchemes) {
    test(`/pm-schedule/daily scrolled to the end of a long list has no violations and no sideways scroll at ${phone.width}px, its scan button and last row in view (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await stubLongDailyList(page);
      const lastHeader = (opened: Page) =>
        opened
          .locator('mat-expansion-panel')
          .filter({ has: opened.locator('.equipment-tasks__title', { hasText: /^اکسترودر 30$/ }) })
          .locator('mat-expansion-panel-header');
      await auditRoute(page, '/pm-schedule/daily', colourScheme, async (opened) => {
        await lastHeader(opened).scrollIntoViewIfNeeded();
        await page.evaluate(() => window.scrollBy(0, document.documentElement.scrollHeight));
        await expect(opened.getByRole('button', { name: 'بازگشت به بالا' })).toBeVisible();
      });
      await expectNoSidewaysScroll(page);

      const hitAtCentre = (locator: Locator) =>
        locator.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return box.top >= 0 && box.bottom <= window.innerHeight && element.contains(hit);
        });
      expect(
        await hitAtCentre(page.getByRole('button', { name: 'اسکن QR تجهیز', exact: true })),
        '«اسکن QR تجهیز» is out of view or covered',
      ).toBe(true);
      expect(await hitAtCentre(lastHeader(page)), 'the last row is under the bars').toBe(true);

      // Focus from the top of the page: the row scrolls into view above both bars.
      await page.evaluate(() => window.scrollTo(0, 0));
      await lastHeader(page).focus();
      expect(await hitAtCentre(lastHeader(page)), 'a focused row is under the bars').toBe(true);
    });
  }

  /**
   * Issue #171: on a phone the top bar steps aside while the page scrolls down and comes back on a
   * small pull up, wherever the page is (`TopBarReveal`, `app-shell.scss`). Over the 30-equipment
   * daily list: in view at the top; out of view (its box ending at or above the screen's top) once
   * scrolled down; back after a 20px pull up, «گشودن منو» hit at its own centre, and the audit graded
   * there, mid-page. Pressed, the floating drawer opens in view under the bar rather than at the top
   * of the page (it is fixed there). Focus moved into the tucked bar brings it back without
   * scrolling the page (`:focus-within`) — moved with `preventScroll`, since a real Tab would also
   * scroll the bar into view and hide whether the rule works.
   */
  for (const colourScheme of colourSchemes) {
    test(`the top bar tucks away on the way down and comes back on a pull up at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await stubLongDailyList(page);
      const toolbar = page.locator('mat-toolbar');
      const menuButton = page.getByRole('button', { name: 'گشودن منو', exact: true });
      const toolbarTop = async () => (await boxOf(toolbar)).top;
      const toolbarBottom = async () => (await boxOf(toolbar)).bottom;
      const hitAtCentre = (locator: Locator) =>
        locator.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return box.top >= 0 && box.bottom <= window.innerHeight && element.contains(hit);
        });

      await auditRoute(page, '/pm-schedule/daily', colourScheme, async (opened) => {
        await expect(opened.locator('mat-expansion-panel').first()).toBeVisible();
        expect(await toolbarTop(), 'the bar is out of view at the top').toBeGreaterThanOrEqual(0);

        await opened.mouse.move(phone.width / 2, phone.height / 2);
        await opened.mouse.wheel(0, 1500);
        await expect
          .poll(toolbarBottom, { message: 'the bar did not tuck away on the way down' })
          .toBeLessThanOrEqual(0);

        await opened.mouse.wheel(0, -20);
        await expect
          .poll(toolbarTop, { message: 'the bar did not come back on a pull up' })
          .toBeGreaterThanOrEqual(0);
        expect(
          await opened.evaluate(() => document.documentElement.scrollTop),
          'the page went back to its top',
        ).toBeGreaterThan(100);
        expect(await hitAtCentre(menuButton), '«گشودن منو» is out of view or covered').toBe(true);
      });

      // The drawer hangs from the bar's lower edge, in view, wherever the page is scrolled.
      await menuButton.click();
      const drawer = page.locator('mat-sidenav');
      const firstEntry = page
        .getByRole('navigation', { name: 'بخش های سامانه' })
        .getByRole('button')
        .first();
      await expect
        .poll(async () => (await boxOf(drawer)).left, { message: 'the drawer did not open' })
        .toBeGreaterThanOrEqual(0);
      await expect
        .poll(async () => (await boxOf(drawer)).right, { message: 'the drawer did not open' })
        .toBeLessThanOrEqual(phone.width);
      const bar = await boxOf(toolbar);
      const drawerBox = await boxOf(drawer);
      expect(
        drawerBox.top,
        'the drawer does not start at the bar’s lower edge',
      ).toBeGreaterThanOrEqual(bar.bottom - 1);
      expect(drawerBox.bottom, 'the drawer runs past the screen').toBeLessThanOrEqual(
        phone.height + 1,
      );
      expect(await hitAtCentre(firstEntry), 'the menu’s first entry is out of view').toBe(true);

      // Tucked again, with focus outside the bar, then focus moved into it.
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'گشودن منو', exact: true })).toBeVisible();
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        window.scrollTo(0, 0);
      });
      await page.mouse.wheel(0, 1500);
      await expect
        .poll(toolbarBottom, { message: 'the bar did not tuck away again' })
        .toBeLessThanOrEqual(0);
      await page
        .getByRole('button', { name: /^حساب کاربری/ })
        .evaluate((button) => (button as HTMLElement).focus({ preventScroll: true }));
      await expect
        .poll(toolbarTop, { message: 'focus inside the tucked bar left it out of view' })
        .toBeGreaterThanOrEqual(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollTop),
        'focusing the bar scrolled the page back to its top',
      ).toBeGreaterThan(100);
    });
  }

  for (const colourScheme of colourSchemes) {
    test(`/pm-schedule/overview's table view has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/pm-schedule/overview', colourScheme, showPmScheduleTable);
      await expectNoSidewaysScroll(page);
    });
  }

  for (const colourScheme of colourSchemes) {
    test(`/qc-executions' reported issues tab has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/qc-executions', colourScheme, (opened) =>
        openReportedIssues(opened, 'چاپ کمرنگ'),
      );
      await expectNoSidewaysScroll(page);
    });

    test(`/qc-executions' reported issues tab without any has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await stubDashboardWithoutIssues(page);
      await auditRoute(page, '/qc-executions', colourScheme, (opened) =>
        openReportedIssues(opened, 'در این بازه ایرادی گزارش نشده است.'),
      );
      await expectNoSidewaysScroll(page);
    });
  }

  for (const colourScheme of colourSchemes) {
    test(`/qc-inspection with an equipment open has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/qc-inspection', colourScheme, (opened) =>
        openQcEquipment(opened, 'اکسترودر نمونه'),
      );
      await expectNoSidewaysScroll(page);
    });
  }

  for (const colourScheme of colourSchemes) {
    test(`/qc-inspection's recording dialog with an issue chosen has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await fakeCameraShowing(page, equipmentQrPayload(SCANNED_EQUIPMENT_ID));
      await auditRoute(page, '/qc-inspection', colourScheme, chooseIssueInRecordingDialog);
      await expectNoSidewaysScroll(page);
    });
  }

  /**
   * Issue #160: «اسکن QR تجهیز» is pinned to the bottom of a phone's screen however far the list
   * scrolls (`src/styles/_pinned-actions.scss`). Thirty equipment make the list several screens
   * long; scrolled to its last equipment's card, the audit grades the pinned bar over the list (and
   * stacked on the back-to-top bar, which shows by then), and the button must still be hit at its
   * own centre — in view, and covered by nothing. One equipment has a long name: its card's name
   * wraps while the time since the last visit stays whole, on the name's line at the end edge.
   */
  for (const colourScheme of colourSchemes) {
    test(`/qc-inspection scrolled to the end of a long list has no violations and no sideways scroll at ${phone.width}px, its scan button in view (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      // After the seeded stub, so this one answers: Playwright consults routes newest first.
      await page.route('**/api/qc-inspections', (route) =>
        route.fulfill({
          json: Array.from({ length: 30 }, (_, index) => ({
            id: `long-${index + 1}`,
            name: index === 0 ? LONG_QC_EQUIPMENT_NAME : `اکسترودر ${index + 1}`,
            retired: false,
            activities: [
              {
                activityId: 'q1',
                activityName: 'بازرسی ابعادی',
                lastPerformedAt: '2026-09-23T06:30:00Z',
              },
              { activityId: 'q2', activityName: 'بازرسی ظاهری', lastPerformedAt: null },
            ],
          })),
        }),
      );
      const headerOf = (opened: Page, name: string | RegExp) =>
        opened
          .locator('mat-expansion-panel')
          .filter({ has: opened.locator('.qc-equipment__title', { hasText: name }) })
          .locator('mat-expansion-panel-header');
      await auditRoute(page, '/qc-inspection', colourScheme, async (opened) => {
        await headerOf(opened, /^اکسترودر 30$/).scrollIntoViewIfNeeded();
        await page.evaluate(() => window.scrollBy(0, document.documentElement.scrollHeight));
        await expect(opened.getByRole('button', { name: 'بازگشت به بالا' })).toBeVisible();
      });
      await expectNoSidewaysScroll(page);

      // The long name wraps; the time stays one line, inside the header, after the name (RTL: to
      // its left) and level with its first line.
      const card = await headerOf(page, LONG_QC_EQUIPMENT_NAME).evaluate((header) => {
        const box = (selector: string) => header.querySelector(selector)!.getBoundingClientRect();
        const outer = header.getBoundingClientRect();
        const title = box('.qc-equipment__title');
        const time = box('.qc-equipment__last-visit');
        return {
          nameWraps: title.height > time.height * 1.5,
          timeInside: time.left >= outer.left && time.right <= outer.right,
          timeAfterName: time.right <= title.left,
          timeOnNameLine: time.top < title.bottom && time.bottom > title.top,
        };
      });
      expect(card, 'the long-named card’s header').toEqual({
        nameWraps: true,
        timeInside: true,
        timeAfterName: true,
        timeOnNameLine: true,
      });

      const hitAtCentre = await page
        .getByRole('button', { name: 'اسکن QR تجهیز', exact: true })
        .evaluate((button) => {
          const box = button.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return box.top >= 0 && box.bottom <= window.innerHeight && button.contains(hit);
        });
      expect(hitAtCentre, '«اسکن QR تجهیز» is out of view or covered').toBe(true);
    });
  }

  for (const colourScheme of colourSchemes) {
    test(`a sales cash plan figure's records have no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/finance/sales-plan', colourScheme, openSalesPlanFigure);
      await expectNoSidewaysScroll(page);
    });

    for (const [state, reach] of [
      ['set aside without a reason', setAsideWithoutReason],
      ['history', openTriageHistory],
    ] as const) {
      test(`a receipt's dialog (${state}) has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
        page,
      }) => {
        await seedAuthenticatedPage(page);
        await auditRoute(page, TRIAGE_ROUTE, colourScheme, reach);
        await expectNoSidewaysScroll(page);
      });
    }

    for (const { invoice, links } of PAID_ELSEWHERE) {
      test(`/finance/invoices/${invoice}'s links to the accounts that paid it have no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
        page,
      }) => {
        await seedAuthenticatedPage(page);
        await auditRoute(page, `/finance/invoices/${invoice}`, colourScheme, (opened) =>
          expectPayingAccountLinks(opened, links),
        );
        await expectNoSidewaysScroll(page);
      });
    }

    test(`an invoice's terms dialog sent incomplete has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/finance/invoices/inv-2', colourScheme, sendIncompleteInvoiceTerms);
      await expectNoSidewaysScroll(page);
    });

    test(`a replacement's dialog, filled, has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/finance/proformas/1', colourScheme, async (opened) => {
        await fillReplacement(opened);
      });
      await expectNoSidewaysScroll(page);
    });

    test(`a paid pro-forma's void dialog has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/finance/proformas/2', colourScheme, openPaidVoid);
      await expectNoSidewaysScroll(page);
    });

    test(`a sales return's decision sent incomplete has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, ACCOUNT_ROUTE, colourScheme, sendIncompleteReturnDecision);
      await expectNoSidewaysScroll(page);
    });

    test(`/finance/customer-accounts searched with no match has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/finance/customer-accounts', colourScheme, searchForNoAccount);
      await expectNoSidewaysScroll(page);
    });

    test(`/orders with an order's details open has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/orders', colourScheme, openOrderDetails);
      await expectNoSidewaysScroll(page);
    });
  }

  for (const colourScheme of colourSchemes) {
    test(`/boms with a registered daily BOM's preview open has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/boms', colourScheme, openBomPreview);
      await expectNoSidewaysScroll(page);
    });
  }

  for (const colourScheme of colourSchemes) {
    test(`/materials with a refused Excel change list open has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/materials', colourScheme, openMaterialImportChangeList);
      await expectNoSidewaysScroll(page);
    });
  }

  for (const colourScheme of colourSchemes) {
    test(`/boms/dashboard with a product's daily BOMs open has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/boms/dashboard', colourScheme, async (opened) => {
        await opened.getByRole('button', { name: 'محصول نمونه', exact: true }).click();
        const lines = opened.getByRole('table', { name: 'اجزا و مواد اولیه' }).first();
        await expect(lines).toBeVisible();
        // The inline weight editor is the widest thing a line card can hold; open it so the
        // sideways-scroll check measures it too.
        await opened
          .getByRole('button', { name: 'ویرایش وزن مواد اولیه مادهٔ اولیهٔ نمونه جز مغزی نمونه' })
          .first()
          .click();
        await lines.scrollIntoViewIfNeeded();
      });
      await expectNoSidewaysScroll(page);
    });
  }

  /**
   * Issue #163: on a phone each list row is a framed card — its first cell the bold title, every
   * other cell its label over a full-width value, and the actions a divided footer. Issue #169: an
   * order number titles `/orders`' cards, so the title shows its column's name beside it, small and
   * muted (`table--labelled-title`), on the same line as the bold number. jsdom has no layout or
   * pseudo-element content, so the card is measured here. Light only: contrast is graded per scheme
   * by the audits above.
   */
  test(`stacked list rows are titled cards at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/orders');
    await expect(page.locator('tbody tr').first()).toBeVisible();
    // The directive labels the cells once the rows are in; the title's label is read from it.
    await expect(page.locator('tbody tr').first().locator('td').first()).toHaveAttribute(
      'data-label',
      'شماره سفارش',
    );

    const cards = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll<HTMLTableRowElement>('tbody tr')).slice(
        0,
        2,
      );
      return rows.map((row) => {
        const [title, products] = Array.from(row.cells);
        const list = products.querySelector('ul.products') as HTMLElement;
        const style = getComputedStyle(row);
        const box = row.getBoundingClientRect();
        const titleLabel = getComputedStyle(title, '::before');
        const number = title.querySelector('bdi.cell-id') as HTMLElement;
        return {
          titleLabel: titleLabel.content,
          titleLabelWeight: Number(titleLabel.fontWeight),
          titleDisplay: getComputedStyle(title).display,
          numberOffset:
            number.getBoundingClientRect().top -
            (title.getBoundingClientRect().top + parseFloat(getComputedStyle(title).paddingTop)),
          titleWeight: Number(getComputedStyle(number).fontWeight),
          productsWidth: list.getBoundingClientRect().width,
          productsCellWidth: products.clientWidth,
          borderBlockStart: style.borderBlockStartWidth,
          borderInlineStart: style.borderInlineStartWidth,
          top: box.top,
          bottom: box.bottom,
        };
      });
    });

    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card.titleLabel, 'the title shows its column name').toContain('شماره سفارش');
      expect(card.titleLabelWeight, 'the column name is lighter than the title').toBeLessThan(600);
      expect(card.titleWeight, 'the title is semibold').toBeGreaterThanOrEqual(600);
      expect(card.titleDisplay, 'the column name and the number share a line').toBe('flex');
      expect(
        Math.abs(card.numberOffset),
        'the number sits beside its column name, not under it',
      ).toBeLessThanOrEqual(8);
      expect(card.productsWidth, '«محصول» spans the card').toBeGreaterThanOrEqual(
        card.productsCellWidth - 1,
      );
      expect(card.borderBlockStart, 'the card is framed').toBe('1px');
      expect(card.borderInlineStart, 'the card is framed').toBe('1px');
    }
    expect(cards[1].top - cards[0].bottom, 'a gap separates the cards').toBeGreaterThan(0);
  });

  /**
   * Issue #169: a list titled by a name keeps its bare bold title — no column name beside a
   * product's name. Light only, like the cards above.
   */
  test(`name-titled cards show no label at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/products');
    const title = page
      .getByRole('table', { name: 'فهرست محصولات' })
      .locator('tbody tr')
      .first()
      .locator('td')
      .first();
    await expect(title).toBeVisible();

    expect(
      await title.evaluate((cell) => getComputedStyle(cell, '::before').content),
      'a name-titled card shows no label',
    ).toBe('none');
  });

  /**
   * Issue #169: a code titles `/standard-boms`' cards, so its column name «کد MI» shows beside it,
   * like the order number above.
   */
  test(`code-titled cards show their column name at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/standard-boms');
    const title = page.locator('tbody tr').first().locator('td').first();
    await expect(title).toHaveAttribute('data-label', 'کد MI');

    expect(
      await title.evaluate((cell) => getComputedStyle(cell, '::before').content),
      'the title shows its column name',
    ).toContain('کد MI');
  });

  /** Issue #114's row-wide hit area must still cover the whole card, not just its title. */
  test(`orders card is tappable across its width at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/orders');
    const row = page.locator('tbody tr').first();
    await expect(row).toBeVisible();
    await row.scrollIntoViewIfNeeded();

    // The far edge from the order number: in RTL that is the card's left.
    const box = await row.boundingBox();
    if (!box) {
      throw new Error('the first order row has no box');
    }
    await page.mouse.click(box.x + 10, box.y + box.height / 2);

    await expect(
      page.getByRole('dialog', { name: 'جزئیات سفارش SO-9999', exact: true }),
    ).toBeVisible();
  });

  /**
   * Issue #166: on a phone `/orders` says a card opens — an arrow at each card's end edge, a hint
   * that speaks of tapping a card — opens with a one-sentence description, and keeps «تعریف سفارش»
   * pinned to the bottom of the screen for the seeded System Admin, a writer. Light only, like the
   * cards above: contrast and sideways scroll are graded by the route audits.
   */
  async function openOrdersOnPhone(page: Page): Promise<Locator> {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/orders');
    const row = page.locator('tbody tr').first();
    await expect(row).toBeVisible();
    await waitForRenderToSettle(page);
    return row;
  }

  test(`orders cards show an arrow at the end edge at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    const row = await openOrdersOnPhone(page);
    const chevron = row.locator('.order-chevron');
    await expect(chevron).toBeVisible();

    const card = await boxOf(row);
    const arrow = await boxOf(chevron);
    const products = await boxOf(row.locator('ul.products'));

    expect(arrow.left, 'the arrow is inside the card').toBeGreaterThanOrEqual(card.left);
    expect(arrow.right, 'the arrow is inside the card').toBeLessThanOrEqual(card.right);
    expect(arrow.top, 'the arrow is inside the card').toBeGreaterThanOrEqual(card.top);
    expect(arrow.bottom, 'the arrow is inside the card').toBeLessThanOrEqual(card.bottom);
    // RTL: the end edge is the card's left.
    expect(arrow.left - card.left, 'the arrow sits at the end edge').toBeLessThan(48);
    expect(
      Math.abs(arrow.top + arrow.height / 2 - (card.top + card.height / 2)),
      'the arrow is centred on the card',
    ).toBeLessThanOrEqual(4);
    expect(products.left, 'no value runs under the arrow').toBeGreaterThanOrEqual(arrow.right);
  });

  test(`tapping the arrow opens the order's details at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    const row = await openOrdersOnPhone(page);
    await row.scrollIntoViewIfNeeded();
    const chevron = row.locator('.order-chevron');
    await expect(chevron).toBeVisible();

    const arrow = await boxOf(chevron);
    const x = arrow.left + arrow.width / 2;
    const y = arrow.top + arrow.height / 2;
    // The arrow lets the tap through to the order-number button's hit area under it.
    expect(
      await page.evaluate(
        ([pointX, pointY]) =>
          document.elementFromPoint(pointX, pointY)?.closest('button')?.getAttribute('aria-label'),
        [x, y] as const,
      ),
      'the arrow takes the tap itself',
    ).toBe('جزئیات سفارش SO-9999');
    await page.mouse.click(x, y);

    await expect(
      page.getByRole('dialog', { name: 'جزئیات سفارش SO-9999', exact: true }),
    ).toBeVisible();
  });

  test(`orders hint speaks of cards at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    await openOrdersOnPhone(page);

    await expect(page.getByText(ORDERS_TOUCH_HINT, { exact: true })).toBeVisible();
    await expect(page.getByText(ORDERS_POINTER_HINT, { exact: true })).toBeHidden();
  });

  test(`orders description is one short sentence at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    await openOrdersOnPhone(page);

    expect((await page.locator('p.page-header__description').innerText()).trim()).toBe(
      ORDERS_DESCRIPTION,
    );
  });

  /** Issue #181: the finance lists' cards open like the orders', their arrow included. */
  for (const { route, chevron, opens } of FINANCE_LISTS) {
    test(`finance list ${route}: a card is tappable across its width at ${phone.width}px`, async ({
      page,
    }) => {
      const row = await openFinanceList(page, route);

      await clickFarEdge(page, row);

      await expect(page).toHaveURL((url) => url.pathname === opens);
    });

    test(`finance list ${route}: a card's arrow sits at its end edge and lets the tap through at ${phone.width}px`, async ({
      page,
    }) => {
      const row = await openFinanceList(page, route);
      const icon = row.locator(chevron);
      await expect(icon).toBeVisible();

      const card = await boxOf(row);
      const arrow = await boxOf(icon);
      expect(arrow.left, 'the arrow is inside the card').toBeGreaterThanOrEqual(card.left);
      expect(arrow.top, 'the arrow is inside the card').toBeGreaterThanOrEqual(card.top);
      expect(arrow.bottom, 'the arrow is inside the card').toBeLessThanOrEqual(card.bottom);
      // RTL: the end edge is the card's left.
      expect(arrow.left - card.left, 'the arrow sits at the end edge').toBeLessThan(48);
      expect(
        Math.abs(arrow.top + arrow.height / 2 - (card.top + card.height / 2)),
        'the arrow is centred on the card',
      ).toBeLessThanOrEqual(4);
      for (const cell of await row.locator('td').all()) {
        expect((await boxOf(cell)).left, 'no value runs under the arrow').toBeGreaterThanOrEqual(
          arrow.right,
        );
      }

      expect(await linksHitAt(icon), 'the arrow takes the tap itself').toEqual([opens]);
      const shown = await boxOf(icon);
      await page.mouse.click(shown.left + shown.width / 2, shown.top + shown.height / 2);
      await expect(page).toHaveURL((url) => url.pathname === opens);
    });
  }

  /**
   * Thirty orders make the list longer than a screen and paged (twenty to a page), so scrolled to
   * its end the back-to-top bar shows too: the pinned bar sits on it, «تعریف سفارش» is hit at its
   * own centre, and the paginator ends above both bars.
   */
  test(`«تعریف سفارش» stays at the bottom of a phone at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    // After the seeded stub, so this one answers: Playwright consults routes newest first.
    await page.route('**/api/orders', (route) =>
      route.fulfill({
        json: {
          items: Array.from({ length: 30 }, (_, index) => ({
            id: `long-${index + 1}`,
            orderNumber: `SO-${1000 + index}`,
            miCodes: [
              {
                manufacturingInstructionId: 'mi-1',
                miCode: '1234',
                productId: '1',
                productName: 'محصول نمونه',
              },
            ],
            dailyBomCount: 0,
          })),
        },
      }),
    );
    await openOrdersOnPhone(page);

    await scrollPage(page, 'bottom');
    await expect(backToTop(page)).toBeVisible();
    // The back-to-top bar's spacer has just lengthened the page: go to its new end.
    await scrollPage(page, 'bottom');
    await waitForRenderToSettle(page);
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
          .map((animation) => animation.finished),
      ),
    );

    const define = page.getByRole('button', { name: 'تعریف سفارش', exact: true });
    await expect(define).toBeEnabled();
    const placed = await define.evaluate((button) => {
      const box = button.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return {
        top: box.top,
        bottom: box.bottom,
        height: box.height,
        viewportHeight: window.innerHeight,
        hit: button.contains(hit),
      };
    });
    expect(placed.bottom, '«تعریف سفارش» is on screen').toBeLessThanOrEqual(placed.viewportHeight);
    expect(placed.top, '«تعریف سفارش» is at the bottom').toBeGreaterThanOrEqual(
      placed.viewportHeight - 128,
    );
    expect(placed.height, '«تعریف سفارش» is a 48px target').toBeGreaterThanOrEqual(48);
    expect(placed.hit, '«تعریف سفارش» is covered').toBe(true);

    const bar = await boxOf(page.locator('.pinned-actions__bar'));
    const paginator = await boxOf(page.locator('app-rows-paginator mat-paginator'));
    expect(paginator.bottom, 'the paginator ends above the pinned bar').toBeLessThanOrEqual(
      bar.top,
    );

    await define.click();
    await expect(page.getByRole('dialog', { name: 'تعریف سفارش' })).toBeVisible();
  });

  /**
   * Issue #165: on a phone the order details fill the screen (`dialog--full-on-phone`), the head
   * at the top and the footer at the bottom; each code sits over its product; the footer is two
   * rows of 48px buttons. Light only, like the cards above.
   */
  test(`order details fill a phone screen at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    const dialog = await openOrderWithTwoCodes(page);
    const viewport = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }));

    const surface = await boxOf(dialog);
    expect(surface.width, 'the dialog spans the screen').toBeGreaterThanOrEqual(viewport.width - 1);
    expect(surface.height, 'the dialog is as tall as the screen').toBeGreaterThanOrEqual(
      viewport.height - 1,
    );

    const close = dialog.getByRole('button', { name: 'بستن', exact: true });
    await expect(close).toBeVisible();
    expect((await boxOf(close)).top, 'the close button is at the top').toBeLessThan(100);

    const remove = await boxOf(dialog.getByRole('button', { name: 'حذف', exact: true }));
    expect(remove.bottom, '«حذف» is on screen').toBeLessThanOrEqual(viewport.height);
  });

  test(`order details stack each code over its product at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    const dialog = await openOrderWithTwoCodes(page);

    const rows = await orderCodeRows(dialog);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.productTop, 'the product is under its code').toBeGreaterThanOrEqual(
        row.codeBottom - 1,
      );
      expect(row.productWidth, 'the product reads across the row').toBeGreaterThanOrEqual(
        row.rowWidth - 1,
      );
    }
  });

  test(`order details footer is two rows of 48px buttons at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    const dialog = await openOrderWithTwoCodes(page);

    const add = await boxOf(
      dialog.getByRole('button', { name: 'افزودن روش تولید (MI)', exact: true }),
    );
    const edit = await boxOf(dialog.getByRole('button', { name: 'ویرایش', exact: true }));
    const remove = await boxOf(dialog.getByRole('button', { name: 'حذف', exact: true }));

    expect(
      Math.abs(add.top - edit.top),
      '«افزودن روش تولید (MI)» and «ویرایش» share a row',
    ).toBeLessThanOrEqual(1);
    expect(remove.top, '«حذف» has its own row under them').toBeGreaterThanOrEqual(edit.bottom);
    for (const [name, box] of [
      ['افزودن روش تولید (MI)', add],
      ['ویرایش', edit],
      ['حذف', remove],
    ] as const) {
      expect(box.height, `«${name}» is a 48px target`).toBeGreaterThanOrEqual(48);
    }
  });

  test(`actions cell is the card footer at ${phone.width}px`, async ({ page }) => {
    await seedAuthenticatedPage(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/users');
    await expect(page.locator('tbody tr').first()).toBeVisible();

    const cells = await page.evaluate(() =>
      Array.from(document.querySelector<HTMLTableRowElement>('tbody tr')?.cells ?? []).map(
        (cell) => ({
          labelled: cell.hasAttribute('data-label'),
          borderBlockStart: getComputedStyle(cell).borderBlockStartWidth,
        }),
      ),
    );

    const footer = cells.at(-1);
    expect(footer?.labelled, 'the last cell is the unlabelled actions cell').toBe(false);
    expect(footer?.borderBlockStart, 'the footer has a divider').toBe('1px');
    expect(
      cells.filter((cell) => cell.labelled).map((cell) => cell.borderBlockStart),
      'no labelled cell has a divider',
    ).toEqual(cells.filter((cell) => cell.labelled).map(() => '0px'));
  });
});

/** The nine lists paged in the browser share one paginator, so one of them stands for all. */
async function stubManyMaterials(page: Page): Promise<void> {
  await page.route('**/api/materials', (route) =>
    route.fulfill({
      json: Array.from({ length: 25 }, (_, index) => ({
        id: String(index + 1),
        name: `مادهٔ شمارهٔ ${index + 1}`,
        code: `RM-${index + 1}`,
      })),
    }),
  );
}

for (const viewport of [{ width: 1280, height: 720 }, phone]) {
  for (const colourScheme of colourSchemes) {
    test(`/materials' second page has no violations at ${viewport.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await seedAuthenticatedPage(page);
      await stubManyMaterials(page);
      await auditRoute(page, '/materials', colourScheme, async (opened) => {
        await opened.getByRole('button', { name: 'صفحه بعد' }).click();
        await expect(opened.getByText('RM-25', { exact: true })).toBeVisible();
      });
      await expectNoSidewaysScroll(page);
    });
  }
}

/**
 * `/pm-dashboard`'s two short tables page 10 rows at a time (issue #159), so with 25 rows each draws
 * a paginator inside its panel — up to three on the page with the follow-up table's, each told apart
 * by its region. Both are turned to their second page before grading.
 */
for (const viewport of [{ width: 1280, height: 720 }, phone]) {
  for (const colourScheme of colourSchemes) {
    test(`/pm-dashboard's paged tables have no violations at ${viewport.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await seedAuthenticatedPage(page);
      await stubPmDashboard(page, 25);
      await auditRoute(page, '/pm-dashboard', colourScheme, async (opened) => {
        for (const [panel, eleventhRow] of [
          ['بیشترین عقب افتادگی', 'اکسترودر نمونه 11'],
          ['برنامه هفت روز آینده', 'تعویض روغن 11'],
        ]) {
          const region = opened.getByRole('region', { name: panel, exact: true });
          await region.getByRole('button', { name: 'صفحه بعد' }).click();
          await expect(region.getByText(eleventhRow, { exact: true })).toBeVisible();
        }
      });
      await expectNoSidewaysScroll(page);
    });
  }
}

/**
 * An equipment folder opens on its history (issue #157), so the route's own audit sees only that
 * tab; each other tab is opened and graded here, on a desktop and on a phone, where the tab bar
 * itself has to fit too. e2 is retired (a read-only plan with its note), e3 empty.
 */
const folderTabs = [
  ['/pm-plans/e1', 'برنامه PM'],
  ['/pm-plans/e2', 'برنامه PM'], // retired: read-only, with its note
  ['/pm-plans/e3', 'برنامه PM'], // empty
  ['/pm-plans/e1', 'فعالیت\u200cهای غیرفعال'],
  ['/pm-plans/e3', 'فعالیت\u200cهای غیرفعال'], // empty
  ['/qc-equipment/e1', 'فعالیت\u200cهای QC تجهیز'],
  ['/qc-equipment/e2', 'فعالیت\u200cهای QC تجهیز'], // retired: read-only, with its note
] as const;

for (const [route, tab] of folderTabs) {
  for (const viewport of [{ width: 1280, height: 720 }, phone]) {
    for (const colourScheme of colourSchemes) {
      test(`${route}'s tab «${tab}» has no violations and no sideways scroll at ${viewport.width}px (${colourScheme})`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await seedAuthenticatedPage(page);
        await auditRoute(page, route, colourScheme, (opened) => openFolderTab(opened, tab));
        await expectNoSidewaysScroll(page);
      });
    }
  }
}

/** A technical folder's history pages 10 rows at a time (issue #157); its second page is graded. */
async function stubLongMaintenanceHistory(page: Page): Promise<void> {
  await page.route(
    (url) => /^\/api\/equipment\/[^/]+\/maintenance-history\/search$/.test(url.pathname),
    (route) =>
      route.fulfill({
        json: Array.from({ length: 25 }, (_, index) => ({
          kind: 'executed',
          id: `x${index + 1}`,
          planItemId: 'p1',
          activityName: `فعالیت شمارهٔ ${index + 1}`,
          dueDate: '2026-09-23',
          performedAt: '2026-09-23T07:00:00.000Z',
          performedBy: 'کاربر نمونه',
          status: 'on_time',
          notes: null,
          daysLate: null,
          activitySpecialty: 'mechanical',
          operatingHours: null,
        })),
      }),
  );
}

for (const viewport of [{ width: 1280, height: 720 }, phone]) {
  for (const colourScheme of colourSchemes) {
    test(`/pm-plans/e1's history on its second page has no violations at ${viewport.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await seedAuthenticatedPage(page);
      await stubLongMaintenanceHistory(page);
      await auditRoute(page, '/pm-plans/e1', colourScheme, async (opened) => {
        await opened.getByRole('button', { name: 'صفحه بعد' }).click();
        await expect(opened.getByText('فعالیت شمارهٔ 11', { exact: true })).toBeVisible();
      });
      await expectNoSidewaysScroll(page);
    });
  }
}

/** «بازگشت به بالا»: on any page scrolled past one screen, never over another control. */
const backToTop = (page: Page): Locator =>
  page.getByRole('button', { name: 'بازگشت به بالا', exact: true });

async function lengthenPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const rows = document.createElement('div');
    for (let row = 1; row <= 80; row++) {
      const line = document.createElement('p');
      const action = document.createElement('button');
      action.type = 'button';
      action.textContent = `ردیف ${row}`;
      // An unstyled button is ~21px tall: below axe's 24×24 target size (WCAG 2.2 SC 2.5.8), which
      // would grade this filler rather than the bar.
      action.style.minBlockSize = '24px';
      action.style.minInlineSize = '24px';
      line.append(action);
      rows.append(line);
    }
    document.querySelector('main')?.append(rows);
  });
}

/** The document and the shell's content: whichever of them overflows is the one that scrolls. */
async function scrollPage(page: Page, to: 'bottom' | number): Promise<void> {
  await page.evaluate((target) => {
    for (const box of [document.documentElement, document.querySelector('mat-sidenav-content')]) {
      box?.scrollTo({ top: target === 'bottom' ? box.scrollHeight : target, behavior: 'instant' });
    }
  }, to);
}

const scrolledBy = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      document.documentElement.scrollTop +
      (document.querySelector('mat-sidenav-content')?.scrollTop ?? 0),
  );

for (const viewport of [{ width: 1280, height: 720 }, phone]) {
  test(`a long page returns to its top in one click at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seedAuthenticatedPage(page);
    await page.goto('/materials');
    const search = page.getByLabel('جستجوی نام یا کد');
    await search.fill('نمونه');
    await waitForRenderToSettle(page);
    await expect(backToTop(page)).toHaveCount(0);

    await lengthenPage(page);
    await scrollPage(page, viewport.height / 2);
    await waitForRenderToSettle(page);
    await expect(backToTop(page)).toHaveCount(0);

    await scrollPage(page, 'bottom');
    await expect(backToTop(page)).toBeVisible();
    // The bar's spacer has just lengthened the page: go to its new end.
    await scrollPage(page, 'bottom');
    const last = await page.getByRole('button', { name: 'ردیف 80', exact: true }).boundingBox();
    const bar = await page.locator('app-back-to-top .bar').boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(bar!.y);
    await page.getByRole('button', { name: 'ردیف 80', exact: true }).click({ trial: true });

    await backToTop(page).click();
    await expect.poll(() => scrolledBy(page)).toBe(0);
    await expect(backToTop(page)).toHaveCount(0);
    await expect(search).toHaveValue('نمونه');
    await expect(page.locator('main')).toBeFocused();
  });

  for (const colourScheme of colourSchemes) {
    test(`the back-to-top bar has no violations at ${viewport.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/materials', colourScheme, async (opened) => {
        await lengthenPage(opened);
        await scrollPage(opened, 'bottom');
        await expect(backToTop(opened)).toBeVisible();
      });
      await expectNoSidewaysScroll(page);
    });
  }
}

test('the login card still fills the screen, with no back-to-top button', async ({ page }) => {
  await page.goto('/login');
  await waitForRenderToSettle(page);
  await expect(backToTop(page)).toHaveCount(0);
  const main = await page.locator('main').boundingBox();
  expect(main!.height).toBeGreaterThanOrEqual(page.viewportSize()!.height);
});

/**
 * Every name in the drawer is readable in full: a long one wraps and its row grows. axe does not
 * grade a cut-off label. The real names are measured first, then a name longer than any of them
 * stands in for entries added later.
 */
const LONG_LABEL = 'نام بسیار بلندی که در یک خط از منوی کناری جا نمی‌شود';

async function openWholeDrawer(page: Page): Promise<Locator> {
  const menuButton = page.getByRole('button', { name: 'گشودن منو', exact: true });
  if (await menuButton.isVisible()) {
    await menuButton.click();
  }
  const drawer = page.getByRole('navigation', { name: 'بخش های سامانه' });
  await expect(drawer).toBeVisible();
  const collapsed = drawer.getByRole('button', { expanded: false });
  while ((await collapsed.count()) > 0) {
    await collapsed.first().click();
    await waitForRenderToSettle(page);
  }
  return drawer;
}

/** What is wrong with the drawer's rows, one line per defect; empty when every name is whole. */
function drawerLabelDefects(drawer: Locator, expectWrapped: boolean): Promise<string[]> {
  return drawer.evaluate((nav, wrapped) => {
    const defects: string[] = [];
    let previousBottom = -Infinity;
    for (const row of nav.querySelectorAll<HTMLElement>('a, button')) {
      const name = row.textContent?.trim() ?? '';
      const label = row.querySelector<HTMLElement>('.entry__label');
      if (label === null) {
        defects.push(`«${name}» has no .entry__label`);
        continue;
      }
      const rowBox = row.getBoundingClientRect();
      const box = label.getBoundingClientRect();
      if (label.scrollWidth > label.clientWidth + 1) {
        defects.push(`«${name}» is cut off`);
      }
      if (
        box.left < rowBox.left - 1 ||
        box.right > rowBox.right + 1 ||
        box.top < rowBox.top - 1 ||
        box.bottom > rowBox.bottom + 1
      ) {
        defects.push(`«${name}» leaves its row`);
      }
      if (rowBox.top < previousBottom - 1) {
        defects.push(`«${name}» overlaps the row above`);
      }
      previousBottom = rowBox.bottom;

      if (wrapped) {
        const text = document.createRange();
        text.selectNodeContents(label);
        const lines = [...text.getClientRects()];
        if (new Set(lines.map((line) => Math.round(line.top))).size < 2) {
          defects.push(`«${name}» does not wrap`);
        }
        if (lines.some((line) => Math.abs(line.right - lines[0].right) > 1)) {
          defects.push(`«${name}» has lines that do not share their start edge`);
        }
      }
    }
    return defects;
  }, expectWrapped);
}

for (const viewport of [{ width: 1280, height: 720 }, phone]) {
  test(`the drawer shows every name in full at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seedAuthenticatedPage(page);
    await page.goto('/');
    await expect(page.locator('app-root')).not.toBeEmpty();
    await waitForRenderToSettle(page);
    const drawer = await openWholeDrawer(page);

    await expect(
      drawer.getByRole('link', { name: 'طبقه‌بندی محصولات', exact: true }),
    ).toBeVisible();
    expect(await drawerLabelDefects(drawer, false)).toEqual([]);

    // Short names keep the design system's row heights.
    const heightOf = (row: Locator): Promise<number> =>
      row.evaluate((element) => element.getBoundingClientRect().height);
    expect(
      await heightOf(drawer.getByRole('button', { name: 'اطلاعات پایه', exact: true })),
    ).toBeCloseTo(40, 0);
    expect(await heightOf(drawer.getByRole('link', { name: 'محصولات', exact: true }))).toBeCloseTo(
      36,
      0,
    );

    await drawer.evaluate((nav, text) => {
      for (const label of nav.querySelectorAll('.entry__label')) {
        label.textContent = text;
      }
    }, LONG_LABEL);
    expect(await drawerLabelDefects(drawer, true)).toEqual([]);
  });
}

/**
 * The product tree: the one thing still edited on it, a folder's code (the System Admin's alone,
 * issue #137), refused under its field and refused by the API in the dialog's alert. Beside them the
 * product form (issue #149) with every attribute chosen, and the edit of a product not classified
 * yet. The states of the list and of a product's page are `productStates` below.
 */
async function openNodeMenuItem(page: Page, node: string, item: string): Promise<void> {
  await page.getByRole('button', { name: `گزینه‌های ${node}`, exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

const PROBLEMS = 'https://my-api-doc.dev/problems';

/** Answers a write on `url` with a 409 of this problem, leaving every read to the seeded stubs. */
async function refuse(page: Page, url: string, problem: Record<string, unknown>): Promise<void> {
  await page.route(url, (route) =>
    route.request().method() === 'GET'
      ? route.fallback()
      : route.fulfill({
          status: 409,
          contentType: 'application/problem+json',
          json: { title: 'Refused', status: 409, ...problem },
        }),
  );
}

async function refuseFolderCode(page: Page): Promise<void> {
  await openNodeMenuItem(page, 'شبکه', 'ویرایش کد');
  const dialog = page.getByRole('dialog', { name: 'ویرایش کد پوشه', exact: true });
  await dialog.getByRole('textbox', { name: 'کد', exact: true }).fill('5');
  await dialog.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await expect(dialog.getByText('کد باید دو رقمی و از ۰۱ تا ۹۹ باشد.')).toBeVisible();
}

for (const colourScheme of colourSchemes) {
  // Issue #148: a code edited to anything but 01–99 is refused under its field.
  test(`/products' folder code refused under its field has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/products', colourScheme, refuseFolderCode);
  });

  test(`/products' folder code refused by the server has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await refuse(page, '**/api/product-folders/f1', {
      type: `${PROBLEMS}/product-tree-code-taken`,
    });
    await auditRoute(page, '/products', colourScheme, async (opened) => {
      await openNodeMenuItem(opened, 'شبکه', 'ویرایش کد');
      const dialog = opened.getByRole('dialog', { name: 'ویرایش کد پوشه', exact: true });
      await dialog.getByRole('textbox', { name: 'کد', exact: true }).fill('05');
      await dialog.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    });
  });

  test(`/products' create form with every attribute chosen has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/products', colourScheme, async (opened) => {
      await opened.getByRole('button', { name: 'محصول جدید', exact: true }).click();
      await chooseClassification(opened);
      // «NEXANS» stays out of names in this branch.
      await expect(opened.getByRole('dialog').getByText('شبکه UTP', { exact: true })).toBeVisible();
    });
  });

  test(`/products' edit of a product not classified yet has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
    page,
  }) => {
    await seedAuthenticatedPage(page);
    await auditRoute(page, '/products', colourScheme, async (opened) => {
      await openNodeMenuItem(opened, 'محصول نمونه', 'ویرایش');
      const dialog = opened.getByRole('dialog', { name: 'ویرایش محصول نمونه' });
      await expect(dialog.getByRole('textbox', { name: 'کد', exact: true })).toHaveValue('TMP-1');
    });
  });
}

/**
 * Product management (issue #151) in the states no `goto` reaches, on a desktop and on a phone, where
 * the panes stack and the tree starts hidden: a chosen branch with its folders open, the filters with
 * chips, nothing found, the MIs unread, a row just edited, each tab of a product's page with a panel
 * open, and the product form telling of a value its new branch does not allow.
 */
interface ProductState {
  readonly name: string;
  readonly route: string;
  readonly prepare?: (page: Page) => Promise<unknown>;
  readonly open: (page: Page) => Promise<void>;
}

const productList = (page: Page) =>
  page.getByRole('region', { name: 'فهرست محصولات', exact: true });

/**
 * Chooses «شبکه», which opens it; on a phone the tree is shown first. The page is lazy, so it may not
 * be there yet: only once the button or the tree shows can it be told which of the two it is.
 */
async function chooseNetwork(page: Page): Promise<void> {
  const show = page.getByRole('button', { name: 'نمایش درخت', exact: true });
  const network = page.getByRole('treeitem', { name: 'شبکه', exact: true });
  await expect(show.or(network)).toBeVisible();
  if (await show.isVisible()) {
    await show.click();
  }
  await network.click();
  await expect(page.getByRole('treeitem', { name: 'UTP', exact: true })).toBeVisible();
}

async function openProductPanel(page: Page, tab: string, panel: RegExp): Promise<void> {
  // The tab's name is the label, then its count; the label is matched literally («(MI)»).
  const label = tab.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await page.getByRole('tab', { name: new RegExp(`^${label}`) }).click();
  await page.getByRole('button', { name: panel }).click();
  await expect(page.getByRole('tabpanel').getByRole('table').first()).toBeVisible();
}

/** Opens the new product form on its temporary way (issue #152). */
async function openTemporaryForm(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'محصول جدید', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'افزودن محصول' });
  await form
    .getByRole('radiogroup', { name: 'روش ثبت', exact: true })
    .getByRole('radio', { name: 'محصول موقت (بدون طبقه‌بندی)', exact: true })
    .click();
  return form;
}

const productStates: readonly ProductState[] = [
  {
    name: 'form of a temporary product, saying what name it will have',
    route: '/products',
    open: async (page) => {
      const form = await openTemporaryForm(page);
      await form
        .getByRole('textbox', { name: 'نام کامل', exact: true })
        .fill('کابل شبکه CAT6 چهار زوج با روکش LSZH مخصوص نصب در محیط بیرونی ۳۰۵ متری');
      await expect(form.getByText('متری *» ثبت می‌شود.')).toBeVisible();
      await expect(form.getByRole('textbox')).toHaveCount(1);
      await expect(form.getByRole('combobox')).toHaveCount(0);
    },
  },
  {
    name: 'form of a temporary product refused without a name',
    route: '/products',
    open: async (page) => {
      const form = await openTemporaryForm(page);
      await form.getByRole('textbox', { name: 'نام کامل', exact: true }).fill('*');
      await form.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(form.locator('mat-error')).toHaveText('نام کامل را وارد کنید.');
    },
  },
  {
    name: 'form of a temporary product whose name is taken',
    route: '/products',
    prepare: (page) =>
      refuse(page, '**/api/temporary-products', {
        type: `${PROBLEMS}/product-full-name-taken`,
        fullName: 'کابل NYY *',
      }),
    open: async (page) => {
      const form = await openTemporaryForm(page);
      await form.getByRole('textbox', { name: 'نام کامل', exact: true }).fill('کابل NYY');
      await form.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(form.getByRole('alert')).toContainText('«کابل NYY *»');
    },
  },
  {
    name: 'form that could not read whether temporary products are allowed',
    route: '/products',
    prepare: (page) =>
      page.route('**/api/temporary-product-registration', (route) =>
        route.fulfill({ status: 500 }),
      ),
    open: async (page) => {
      await page.getByRole('button', { name: 'محصول جدید', exact: true }).click();
      const form = page.getByRole('dialog', { name: 'افزودن محصول' });
      await expect(form.getByRole('button', { name: 'تلاش دوباره', exact: true })).toBeVisible();
      await expect(form.getByRole('combobox', { name: 'خانواده محصول' })).toBeVisible();
    },
  },
  {
    name: 'form refused because no family is defined',
    route: '/products',
    prepare: (page) =>
      page.route('**/api/product-families', (route) => route.fulfill({ json: [] })),
    open: async (page) => {
      await page.getByRole('button', { name: 'محصول جدید', exact: true }).click();
      const form = page.getByRole('dialog', { name: 'افزودن محصول' });
      await expect(form.getByText('هنوز خانواده محصولی تعریف نشده است.')).toBeVisible();
      await form.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(form.getByRole('alert')).toBeVisible();
    },
  },
  {
    name: 'list narrowed to a branch, its folder open',
    route: '/products',
    open: chooseNetwork,
  },
  {
    name: 'list filtered, its filters open',
    route: '/products',
    open: async (page) => {
      await productList(page)
        .getByRole('button', { name: /^فیلترها/ })
        .click();
      await productList(page).getByRole('combobox', { name: 'مارک' }).click();
      await page.getByRole('option', { name: 'LEGRAND', exact: true }).click();
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('button', { name: 'حذف فیلتر مارک: LEGRAND', exact: true }),
      ).toBeVisible();
    },
  },
  {
    name: 'list with nothing found',
    route: '/products',
    open: async (page) => {
      await page.getByRole('textbox', { name: 'جستجو در محصولات', exact: true }).fill('فیبر');
      await expect(page.getByText('محصولی با این شرایط پیدا نشد.')).toBeVisible();
    },
  },
  {
    name: 'list whose MIs could not be read',
    route: '/products',
    prepare: (page) =>
      page.route(
        (url) => url.pathname === '/api/manufacturing-instructions',
        (route) => route.fulfill({ status: 500 }),
      ),
    open: async (page) => {
      await expect(productList(page).getByRole('alert')).toBeVisible();
      await expect(productList(page).getByText('نامشخص').first()).toBeVisible();
    },
  },
  {
    name: 'list marking the product just edited',
    route: '/products',
    prepare: (page) =>
      page.route('**/api/products/2', (route) => route.fulfill({ status: 204, body: '' })),
    open: async (page) => {
      await openNodeMenuItem(page, 'شبکه UTP LEGRAND', 'ویرایش');
      await page.getByRole('dialog').getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(productList(page).getByText('ویرایش شد', { exact: true })).toBeVisible();
    },
  },
  {
    name: 'page with an MI open',
    route: '/products/1',
    open: (page) => openProductPanel(page, 'روش‌های تولید (MI)', /^1234/),
  },
  {
    name: 'page with a standard BOM open',
    route: '/products/1',
    open: (page) => openProductPanel(page, 'آنالیزهای استاندارد', /^1234/),
  },
  {
    name: 'page of a product that is not there',
    route: '/products/none',
    open: (page) => expect(page.getByText('این محصول پیدا نشد.')).toBeVisible(),
  },
  {
    name: 'form telling of a value its new branch does not allow',
    route: '/products',
    open: async (page) => {
      await page.getByRole('button', { name: 'محصول جدید', exact: true }).click();
      await chooseOption(page, 'خانواده محصول', 'شبکه');
      await chooseOption(page, 'نوع کابل', 'UTP');
      await chooseOption(page, 'مارک', 'LEGRAND');
      await chooseOption(page, 'نوع کابل', 'FTP');
      await expect(page.getByText('مقدار «LEGRAND» در این شاخه مجاز نیست')).toBeVisible();
    },
  },
];

async function auditProducts(
  page: Page,
  { route, prepare, open }: ProductState,
  colourScheme: (typeof colourSchemes)[number],
): Promise<void> {
  await seedAuthenticatedPage(page);
  await prepare?.(page);
  await auditRoute(page, route, colourScheme, open);
}

for (const state of productStates) {
  for (const colourScheme of colourSchemes) {
    test(`product management: the ${state.name} has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
      page,
    }) => {
      await auditProducts(page, state, colourScheme);
    });

    test.describe('on a phone', () => {
      test.use({ viewport: phone, hasTouch: true });

      test(`product management: the ${state.name} has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
        page,
      }) => {
        await auditProducts(page, state, colourScheme);
        await expectNoSidewaysScroll(page);
      });
    });
  }
}

/**
 * The product classification (issue #149) in the states no `goto` reaches: its dialogs, the
 * confirmation that lists the products a change alters (test-local 409s answer the writes), a
 * family's allowed values refused as in use, and an attribute order refused. Each is graded at
 * desktop width and, for sideways scroll too, on a phone — a five-level family is defined there as
 * well.
 */
const CLASSIFICATION = '/product-classification';
const FAMILY = '/product-classification/families/fam-1';

const CHANGE_UNCONFIRMED = {
  type: `${PROBLEMS}/product-classification-change-unconfirmed`,
  products: [
    {
      id: '2',
      fullName: 'شبکه UTP LEGRAND',
      newFullName: 'شبکه U/UTP LEGRAND',
      fullCode: '02/03/07',
      newFullCode: '02/04/01',
      path: ['شبکه', 'UTP', 'LEGRAND'],
      newPath: ['شبکه', 'U/UTP', 'LEGRAND'],
      inUse: true,
    },
  ],
};

const VALUE_IN_USE = {
  type: `${PROBLEMS}/record-has-dependents`,
  recordType: 'ProductAttributeValue',
  dependents: [{ kind: 'product', count: 1, names: ['شبکه UTP LEGRAND'] }],
};

interface ClassificationState {
  readonly name: string;
  readonly route: string;
  /** The write refused, and how. */
  readonly refusal?: readonly [url: string, problem: Record<string, unknown>];
  readonly open: (page: Page) => Promise<void>;
}

async function openValueRename(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'تغییر نام مقدار UTP', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'تغییر نام مقدار UTP', exact: true });
  await dialog.getByRole('textbox', { name: 'نام مقدار', exact: true }).fill('U/UTP');
}

const temporaryRegistration = (page: Page) =>
  page.getByRole('region', { name: 'ثبت محصول موقت', exact: true });
const temporarySwitch = (page: Page) =>
  temporaryRegistration(page).getByRole('switch', { name: 'ثبت محصول موقت', exact: true });

const classificationStates: readonly ClassificationState[] = [
  // Issue #152. On, it is graded on the bare route.
  {
    name: 'temporary registration switched off',
    route: CLASSIFICATION,
    open: async (page) => {
      await expect(temporarySwitch(page)).toBeChecked();
      await temporarySwitch(page).click();
      await expect(temporarySwitch(page)).not.toBeChecked();
    },
  },
  {
    name: 'temporary registration switch refused, still on',
    route: CLASSIFICATION,
    refusal: ['**/api/temporary-product-registration', { type: `${PROBLEMS}/unexpected` }],
    open: async (page) => {
      await temporarySwitch(page).click();
      await expect(temporaryRegistration(page).getByRole('alert')).toBeVisible();
      await expect(temporarySwitch(page)).toBeChecked();
    },
  },
  {
    name: 'new family dialog, refused without a name',
    route: CLASSIFICATION,
    open: async (page) => {
      await page.getByRole('button', { name: 'خانواده جدید', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'خانواده جدید', exact: true });
      await chooseOption(page, 'افزودن ویژگی', 'نوع کابل');
      await chooseOption(page, 'افزودن ویژگی', 'مارک');
      await dialog.getByRole('button', { name: 'ذخیره', exact: true }).click();
      await expect(dialog.getByText('نام را وارد کنید.')).toBeVisible();
    },
  },
  {
    name: 'value rename dialog',
    route: CLASSIFICATION,
    open: openValueRename,
  },
  {
    name: 'confirmation of the products a change alters',
    route: CLASSIFICATION,
    refusal: ['**/api/product-attributes/a1/values/v1', CHANGE_UNCONFIRMED],
    open: async (page) => {
      await openValueRename(page);
      await page.getByRole('dialog').getByRole('button', { name: 'ذخیره', exact: true }).click();
      const confirmation = page.getByRole('dialog', { name: 'تایید تغییر محصولات', exact: true });
      await expect(confirmation.getByText('شبکه U/UTP LEGRAND', { exact: true })).toBeVisible();
    },
  },
  {
    name: 'value deletion refused as in use',
    route: CLASSIFICATION,
    refusal: ['**/api/product-attributes/a1/values/v1', VALUE_IN_USE],
    open: async (page) => {
      await page.getByRole('button', { name: 'حذف مقدار UTP', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'حذف مقدار' });
      await dialog.getByRole('button', { name: 'حذف مقدار', exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
    },
  },
  {
    name: 'allowed values of a branch refused as in use',
    route: FAMILY,
    refusal: ['**/api/product-families/fam-1/allowed-values', VALUE_IN_USE],
    open: async (page) => {
      const section = page.getByRole('region', { name: 'مقادیر مجاز', exact: true });
      await section.getByRole('combobox', { name: 'ویژگی' }).click();
      await page.getByRole('option', { name: 'مارک', exact: true }).click();
      await section.getByRole('combobox', { name: 'شاخه' }).click();
      await page.getByRole('option', { name: 'UTP', exact: true }).click();
      // «همه شاخه‌ها», on screen until the branch's list is drawn, leaves «LEGRAND» unticked — where
      // `uncheck()` finds nothing to do and clicks nothing.
      const legrand = section.getByRole('checkbox', { name: 'LEGRAND', exact: true });
      await expect(legrand).toBeChecked();
      await legrand.uncheck();
      await section.getByRole('button', { name: 'ذخیره مقادیر', exact: true }).click();
      await expect(section.getByRole('alert')).toBeVisible();
    },
  },
  {
    name: 'tree order refused',
    route: FAMILY,
    refusal: [
      '**/api/product-families/fam-1',
      { type: `${PROBLEMS}/product-family-structure-incomplete`, branches: ['NEXANS'] },
    ],
    open: async (page) => {
      const section = page.getByRole('region', { name: 'ترتیب در درخت', exact: true });
      await section.getByRole('button', { name: 'بالا بردن مارک', exact: true }).click();
      await section.getByRole('button', { name: 'ذخیره ترتیب', exact: true }).click();
      await expect(section.getByRole('alert')).toBeVisible();
    },
  },
  {
    name: 'dialog adding an attribute, with its values and a product’s',
    route: FAMILY,
    open: async (page) => {
      await page.getByRole('button', { name: 'افزودن ویژگی', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'افزودن ویژگی به شبکه', exact: true });
      await dialog.getByRole('combobox', { name: 'ویژگی' }).click();
      await page.getByRole('option', { name: 'نوع بسته بندی', exact: true }).click();
      await dialog.getByRole('checkbox', { name: 'حلقه', exact: true }).check();
      await chooseOption(page, 'شبکه UTP LEGRAND', 'حلقه');
    },
  },
];

async function auditClassification(
  page: Page,
  { route, refusal, open }: ClassificationState,
  colourScheme: (typeof colourSchemes)[number],
): Promise<void> {
  await seedAuthenticatedPage(page);
  if (refusal !== undefined) {
    await refuse(page, ...refusal);
  }
  await auditRoute(page, route, colourScheme, open);
}

for (const state of classificationStates) {
  for (const colourScheme of colourSchemes) {
    test(`product classification: the ${state.name} has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
      page,
    }) => {
      await auditClassification(page, state, colourScheme);
    });

    test.describe('on a phone', () => {
      test.use({ viewport: phone, hasTouch: true });

      test(`product classification: the ${state.name} has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
        page,
      }) => {
        await auditClassification(page, state, colourScheme);
        await expectNoSidewaysScroll(page);
      });
    });
  }
}

for (const colourScheme of colourSchemes) {
  for (const [state, reach] of [
    ['a program that lacks fields', openRefusedShiftProgram],
    ['a program the API refused', openShiftProgramRefusedByTheApi],
    ['the first program', openFirstShiftProgram],
    ['a day’s correction', openShiftDayCorrection],
    ['a cancellation', openShiftProgramCancellation],
  ] as const) {
    test(`/shift-programs with ${state} open has no WCAG A or AA accessibility violations (${colourScheme})`, async ({
      page,
    }) => {
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/shift-programs', colourScheme, reach);
    });

    test.describe('on a phone', () => {
      test.use({ viewport: phone, hasTouch: true });

      test(`/shift-programs with ${state} open has no violations and no sideways scroll at ${phone.width}px (${colourScheme})`, async ({
        page,
      }) => {
        await seedAuthenticatedPage(page);
        await auditRoute(page, '/shift-programs', colourScheme, reach);
        await expectNoSidewaysScroll(page);
      });
    });
  }
}
