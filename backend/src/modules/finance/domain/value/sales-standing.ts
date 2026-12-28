import { CalendarDate } from './calendar-date.vo';
import { InvoiceFlag } from './invoice-flags';
import { LinkedInvoice } from './linked-invoice';
import { ProformaFlag } from './proforma-flags';
import { ProformaStatusName } from './proforma-status-name';
import {
  PlanCustomer,
  PlanInvoice,
  PlanOpening,
  PlanProforma,
  PlanReceipt,
} from './sales-plan';
import { UnlinkedInvoice } from './unlinked-invoice';

/** A pro-forma as the sales plan reads it, and what else about it may need someone (area 8). */
export interface StandingProforma extends PlanProforma {
  /** `awaiting` without a record. */
  readonly status: ProformaStatusName;
  readonly validUntil: CalendarDate | null;
  /** As the pro-forma list shows them; none for one no longer held. */
  readonly flags: readonly ProformaFlag[];
  /** Its linked invoices with no active conversion and an amount for it above 0. */
  readonly toConvert: readonly LinkedInvoice[];
}

/** An invoice with terms in force, with its flags as the invoice list shows them. */
export interface StandingInvoice extends PlanInvoice {
  readonly flags: readonly InvoiceFlag[];
}

/** A sales return that needs someone (area 7's flags): one part of it, for one invoice. */
export interface StandingReturn {
  readonly status: 'undecided' | 'mismatched' | 'before-start';
  /** `null` when the sales data no longer holds it. */
  readonly number: string | null;
  readonly reference: string;
  readonly date: CalendarDate | null;
  /** In Rial: its own; when no longer held, what its decision applied. */
  readonly amount: bigint;
  /** Whose account it is decided on: the one that decided it, else the return's customer now. */
  readonly customer: PlanCustomer | null;
  readonly invoice: {
    readonly reference: string;
    readonly number: string | null;
  } | null;
}

/**
 * Where sales stand now: everything the sales plan and the follow-ups are
 * decided from (area 8, design §7), read once — so the two never disagree on
 * the same item.
 */
export interface SalesStanding {
  readonly today: CalendarDate;
  /** Those no longer held included, their number `null`. */
  readonly proformas: readonly StandingProforma[];
  /** Those with terms in force, held or not. */
  readonly invoices: readonly StandingInvoice[];
  /** One per account with active opening obligations. */
  readonly openings: readonly PlanOpening[];
  readonly receipts: readonly PlanReceipt[];
  readonly returns: readonly StandingReturn[];
  readonly invoicesWithoutTerms: readonly UnlinkedInvoice[];
}
