import { SalesAccountAction } from '@finance/domain/value/account-entry';
import {
  CustomerAccountFlag,
  ReceiptFlag,
} from '@finance/domain/value/account-flags';
import { AccountSettlementKind } from '@finance/domain/value/account-settlement';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import {
  StatementLine,
  StatementState,
  StatementTotals,
} from '@finance/domain/value/customer-statement';
import { ReceiptCheque, ReceiptKind } from '@finance/domain/value/receipt';
import { PaymentMethod } from '@finance/domain/value/settlement-term';

import { ReceiptReference } from './proforma.read-model';
import {
  ReturnPartReading,
  SalesReturnReference,
} from './return-part.read-model';

export type { ReceiptReference } from './proforma.read-model';

/**
 * A customer as the customer list shows it (area 4, design §5.4): every
 * amount in Rial, as of the sales data now.
 */
export interface CustomerAccountListItem {
  readonly detailCode: string;
  /** As the sales data names the customer now; `null` when it names it nowhere. */
  readonly name: string | null;
  /** The customer's receipts' unallocated amounts (only those allocated to sales; a bounced cheque's not counted). */
  readonly unallocated: bigint;
  readonly creditBalance: bigint;
  /** What the active firm obligations of its pro-formas and invoices (its customer now) still owe. */
  readonly firmOutstanding: bigint;
  readonly flags: CustomerAccountFlag[];
}

/** A customer's account page (area 4, design §5.4). */
export interface CustomerAccountDetail extends CustomerAccountListItem {
  readonly version: number;
  readonly openingCredit: bigint;
  /**
   * The customer's receipts allocated to sales in the sales data now, then
   * each with an active settlement of this account the sales data no longer
   * holds as the customer's — by date (newest first), voucher number (highest
   * first), cheque number; those it no longer holds at all last.
   */
  readonly receipts: readonly ReceiptReading[];
  /**
   * Every active firm obligation of its pro-formas and invoices, then any other this
   * account settles — by due date, document number, then term order.
   */
  readonly obligations: readonly AccountObligationReading[];
  /** (Area 8) the same and the forecasts, with their state and totals. */
  readonly statement: CustomerStatementReading;
  /** The active settlements, newest first. */
  readonly settlements: readonly SettlementReading[];
  /**
   * (Area 7) the customer's sales returns now, and those this account decided
   * whatever became of them — by date (newest first), the ones the sales
   * data no longer holds last.
   */
  readonly returns: readonly ReturnPartReading[];
  /** Newest first, one per row of a write; without what the treasurer decided. */
  readonly history: readonly AccountEntryReading[];
}

/** One receipt on the account page; the sales data's facts all `null` when it no longer holds it (`inNosa` false). */
export interface ReceiptReading {
  readonly reference: string;
  /** `null` when the sales data no longer holds it (the contract has no value for that yet). */
  readonly kind: ReceiptKind | null;
  readonly inNosa: boolean;
  readonly date: CalendarDate | null;
  readonly voucherNumber: string | null;
  readonly description: string | null;
  readonly cheque: ReceiptCheque | null;
  readonly amount: bigint | null;
  readonly allocated: bigint;
  readonly toCredit: bigint;
  readonly unallocated: bigint;
  readonly flags: ReceiptFlag[];
  readonly canAllocate: boolean;
  readonly canMoveToCredit: boolean;
  /** (Area 5) a bounced cheque something is used of, still this customer's. */
  readonly canReturnToUnpaid: boolean;
  /** (Area 5) the same, not yet awaiting collection for this bounce. */
  readonly canAwaitCollection: boolean;
}

/**
 * An obligation as a reference to it reads: its pro-forma, or (area 3b) the
 * invoice whose own terms made it — the other pair `null`, a converted
 * invoice's included. A number is `null` when the sales data no longer holds
 * the document. An opening obligation has both pairs `null`.
 */
export interface ObligationReference {
  readonly proformaReference: string | null;
  readonly proformaNumber: string | null;
  readonly invoiceReference: string | null;
  readonly invoiceNumber: string | null;
  readonly obligationId: string;
  readonly title: string;
  /** A debt from before finance's start, behind no document. */
  readonly opening: boolean;
  /** When an opening one is due, undone or not, which no list may hold; `null` for any other. */
  readonly openingDueDate: CalendarDate | null;
}

/** One obligation on the account page, with what every account settled of it. */
export interface AccountObligationReading extends ObligationReference {
  readonly amount: bigint;
  readonly dueDate: CalendarDate;
  readonly methods: readonly PaymentMethod[];
  readonly settled: bigint;
  /** (Area 7b) what closing its pro-forma released: no longer owed, though nothing paid it. */
  readonly released: bigint;
  /** The amount less both. */
  readonly stillOwed: bigint;
}

/**
 * (Area 8, design §5.2) «صورت‌حساب تعهدات»: every active obligation, firm and
 * forecast, of the customer's pro-formas and invoices, paid ones too, then
 * any other this account settles — by due date, document number, then term
 * order. Credit and unallocated money are not taken off its totals.
 */
export interface CustomerStatementReading {
  readonly rows: readonly StatementRowReading[];
  readonly firm: StatementTotals;
  readonly forecast: StatementTotals;
  /** The customer's invoices nobody owes yet: a part of them is unlinked and has no terms. */
  readonly invoicesWithoutTerms: {
    readonly count: number;
    /** In Rial: their unlinked parts. */
    readonly amount: bigint;
  };
}

export interface StatementRowReading
  extends AccountObligationReading, StatementLine {
  readonly state: StatementState;
}

/** One active settlement of the account. */
export interface SettlementReading {
  readonly id: string;
  readonly kind: AccountSettlementKind;
  readonly amount: bigint;
  readonly at: Date;
  /** The name as it stood. */
  readonly by: string;
  readonly receipt: ReceiptReference | null;
  readonly obligation: ObligationReference | null;
  /** (Area 7) the return whose decision made it; `null` for any other. */
  readonly salesReturn: SalesReturnReference | null;
}

/** One entry of the account's history. */
export interface AccountEntryReading {
  readonly action: SalesAccountAction;
  /** The name as it stood. */
  readonly by: string;
  readonly at: Date;
  readonly reason: string | null;
  readonly amount: bigint | null;
  readonly receipt: ReceiptReference | null;
  readonly obligation: ObligationReference | null;
  /** (Area 7) the return whose decision made it; `null` for any other. */
  readonly salesReturn: SalesReturnReference | null;
  /** (Area 7b) the pro-forma a `free-proforma` or `undo-release` entry is about, its number `null` when the sales data no longer holds it; `null` for any other. */
  readonly proforma: {
    readonly reference: string;
    readonly number: string | null;
  } | null;
}
