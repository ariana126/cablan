import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ConversionProposal } from '@finance/domain/value/conversion-proposal';
import { Delivery } from '@finance/domain/value/delivery-schedule';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { Obligation } from '@finance/domain/value/obligation';
import { ProformaFlag } from '@finance/domain/value/proforma-flags';
import { ProformaLine } from '@finance/domain/value/proforma-line';
import { ProformaMove } from '@finance/domain/value/proforma-move';
import {
  ProformaMoveName,
  ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { ResolvedSettlement } from '@finance/domain/value/settlement-terms';

import {
  ProformaEndingReading,
  ProformaLinkReading,
  TermsProposalReading,
} from './proforma-link.read-model';
import {
  ReturnPartReading,
  SalesReturnReference,
} from './return-part.read-model';

/** A pro-forma as the list shows it: the sales data's facts and its status. */
export interface ProformaListItem {
  readonly proforma: ProformaSummary;
  readonly status: ProformaStatusName;
  readonly approvalDate: CalendarDate | null;
  /** As of today in Tehran and the final amount now, never stored. */
  readonly flags: ProformaFlag[];
  /** How many invoices it has: the rows of its page's invoice section. */
  readonly invoiceCount: number;
}

/**
 * One pro-forma's page: the list's item, the moves allowed now, its history,
 * and (area 2) its record's version, its terms against the final amount now
 * (`null` while none were saved), its deliveries by number and its
 * obligations in reading order, and (area 3) its invoices. Nosa's payment
 * terms ride on `proforma`.
 */
export interface ProformaDetail extends ProformaListItem {
  readonly allowedMoves: ProformaMoveName[];
  /** Newest first. */
  readonly history: ProformaMove[];
  readonly version: number;
  readonly settlement: ResolvedSettlement | null;
  readonly deliveries: readonly Delivery[];
  readonly obligations: readonly Obligation[];
  /**
   * (Area 3) every invoice the sales data links to it now, then any of an
   * active conversion it no longer links — by date, then number, unlinked
   * last.
   */
  readonly invoices: readonly ProformaInvoice[];
  /**
   * By obligation id, for those an invoice concerns: the invoice a firm one
   * came from, and the one whose conversion took a forecast out.
   */
  readonly obligationInvoices: ReadonlyMap<string, ObligationInvoices>;
  /** The number of every invoice the sales data links to it now, by reference. */
  readonly invoiceNumbers: ReadonlyMap<string, string>;
  /**
   * (Area 4) by obligation id, for its firm obligations alone (active or
   * out): what is settled of each, what it still owes, and the active
   * settlements that settle it.
   */
  readonly obligationSettlements: ReadonlyMap<
    string,
    ObligationSettlementDetail
  >;
  /** (Area 7) the return of each decision the history names, by the decision's id. */
  readonly historyReturns: ReadonlyMap<string, SalesReturnReference>;
  /** (Area 7b) what each would do now; `null` when its status doesn't allow the move. */
  readonly endings: {
    readonly void: ProformaEndingReading | null;
    readonly close: ProformaEndingReading | null;
  };
  /** (Area 7b) its own link in force. */
  readonly link: ProformaLinkReading | null;
  /** The links in force pointing at it: the replacement, then the add-ons by number. */
  readonly linkedFrom: readonly ProformaLinkReading[];
  readonly canLink: boolean;
  readonly termsProposal: TermsProposalReading | null;
  /** The number of each other pro-forma its links or history name, by reference, when the sales data holds it. */
  readonly proformaNumbers: ReadonlyMap<string, string>;
}

/**
 * A receipt as a reference to it reads (area 4's `ReceiptRefView`): its
 * label, the sales data's description, and whether the sales data still
 * holds it — named by its reference when it no longer does.
 */
export interface ReceiptReference {
  readonly reference: string;
  readonly label: string;
  readonly description: string | null;
  readonly inNosa: boolean;
}

/** One active settlement of a firm obligation, as its pro-forma's page shows it (area 4). */
export interface ObligationSettlementReading {
  readonly id: string;
  readonly kind: 'allocation' | 'credit-spend' | 'return';
  /** In Rial. */
  readonly amount: bigint;
  /** The customer account it came from. */
  readonly accountDetailCode: string;
  /** An allocation's receipt; `null` for a credit spend or a return (area 7). */
  readonly receipt: ReceiptReference | null;
  /** (Area 7) a return's number; `null` for any other, or when the sales data no longer holds the return. */
  readonly returnNumber: string | null;
}

/** What is settled of a firm obligation (area 4, design §5.2), in Rial, and by what, oldest first. */
export interface ObligationSettlementDetail {
  readonly settled: bigint;
  /** (Area 7b) what closing its pro-forma released: no longer owed, though nothing paid it. */
  readonly released: bigint;
  /** The amount less both. */
  readonly stillOwed: bigint;
  readonly settlements: readonly ObligationSettlementReading[];
}

/**
 * An invoice of a pro-forma as its page shows it (area 3): what the sales
 * data says of it now — all `null` when it no longer links it — whether it
 * has an active conversion here, and what may be done with it.
 */
export interface ProformaInvoice {
  readonly reference: string;
  readonly number: string | null;
  readonly date: CalendarDate | null;
  readonly amountForProforma: bigint | null;
  readonly totalAmount: bigint | null;
  readonly linked: boolean;
  readonly status: 'converted' | 'not-converted';
  /** Every condition of a conversion holds now (design §5.1). */
  readonly canConvert: boolean;
  /** Converted, and the pro-forma approved. */
  readonly canUndo: boolean;
  /** (Area 7) what was returned of it on this pro-forma. */
  readonly returns: readonly ReturnPartReading[];
}

/** The invoices an obligation concerns, by reference. */
export interface ObligationInvoices {
  readonly invoice: string | null;
  readonly outInvoice: string | null;
}

/** The proposal for one invoice (area 3), the invoice as linked now, and the version it was made at. */
export interface ConversionProposalReading {
  readonly invoice: LinkedInvoice;
  readonly proposal: ConversionProposal;
  readonly version: number;
}

/** A pro-forma's lines as the sales data holds them now, in its order, and their sum. */
export interface ProformaLinesReading {
  readonly items: readonly ProformaLine[];
  readonly total: bigint;
}
