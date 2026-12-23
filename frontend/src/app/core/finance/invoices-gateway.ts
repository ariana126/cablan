import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FinanceService } from '../../api/finance/finance.service';
import {
  InvoiceDetailView,
  InvoiceHistoryEntryView,
  InvoiceListItemView,
  InvoiceObligationView,
  InvoiceTermView,
  OpenProformaView,
} from '../../api/model';
import {
  AppAmountKind,
  AppObligationSettlement,
  AppPaymentMethod,
  toAppObligationSettlement,
} from './proformas-gateway';
import { AppDocumentReturnFlag, AppReturnPart, toAppReturnPart } from './return-part';

/** Whether an invoice's settlement terms are in force. */
export type AppSalesInvoiceStatus = 'without-terms' | 'with-terms';

/** What needs follow-up, in the API's order. */
export type AppSalesInvoiceFlag =
  | 'invoice-mismatch'
  | 'customer-mismatch'
  | 'no-detail-code'
  | 'bounced-cheque'
  | 'bounced-cheque-awaiting'
  | AppDocumentReturnFlag;

/** When an invoice's term falls due: a fixed date, or N days after the invoice's own. */
export type AppInvoiceDueBasis = 'date' | 'after-invoice';

/**
 * A sales invoice no pro-forma stands behind, wholly or in part (finance area 3b), read live from
 * Nosa. One with terms stays listed once Nosa no longer holds it: `inNosa` is then `false`, and its
 * number, date, customer and amounts `null`.
 */
export interface AppSalesInvoice {
  /** The source's key — opaque, never parsed. */
  readonly reference: string;
  readonly inNosa: boolean;
  /** An identifier: kept in Latin digits. */
  readonly number: string | null;
  /** ISO calendar date. */
  readonly date: string | null;
  /** `null` for a customer without a detail code too. */
  readonly customer: { readonly detailCode: string; readonly name: string | null } | null;
  /** In Rial: the part no pro-forma stands behind — what its terms must add up to. */
  readonly amount: number | null;
  /** In Rial: the whole invoice. */
  readonly totalAmount: number | null;
  readonly status: AppSalesInvoiceStatus;
  /** In Rial, of its active obligations; `null` without terms. */
  readonly stillOwed: number | null;
  readonly flags: readonly AppSalesInvoiceFlag[];
}

/** One term as a save sends it; fields its kind or basis doesn't use are `null`. */
export interface AppInvoiceTermInput {
  readonly amountKind: AppAmountKind;
  /** Rials for a fixed amount, the whole percentage for a percentage, `null` for the remainder. */
  readonly amount: number | null;
  readonly methods: readonly AppPaymentMethod[];
  readonly dueBasis: AppInvoiceDueBasis;
  /** A fixed date's: ISO calendar date. */
  readonly dueDate: string | null;
  /** Days after the invoice's date. */
  readonly dueDays: number | null;
}

/** One term in force, titled «قسط n» by the server. */
export interface AppInvoiceTerm extends AppInvoiceTermInput {
  readonly title: string;
}

/** A firm obligation the terms made, or one a later save or removal took out of the totals. */
export interface AppInvoiceObligation {
  readonly id: string;
  readonly title: string;
  readonly amount: number;
  /** ISO calendar date. */
  readonly dueDate: string;
  readonly methods: readonly AppPaymentMethod[];
  readonly state: 'active' | 'out';
  readonly settled: number;
  readonly stillOwed: number;
  /** Its active settlements, oldest first. */
  readonly settlements: readonly AppObligationSettlement[];
}

/** A pro-forma of the same customer not fully invoiced yet: this invoice may really be of it. */
export interface AppOpenProforma {
  readonly proformaReference: string;
  readonly proformaNumber: string;
  /** In Rial: the part not invoiced. */
  readonly amount: number;
}

export interface AppInvoiceHistoryEntry {
  readonly action: 'register-terms' | 'change-terms' | 'remove-terms';
  /** The user's name, as it stood then. */
  readonly by: string;
  /** ISO instant. */
  readonly at: string;
  readonly reason: string | null;
}

export interface AppInvoiceDetail extends AppSalesInvoice {
  /** Sent back by every write. */
  readonly version: number;
  /** `null` while none are in force. */
  readonly terms: readonly AppInvoiceTerm[] | null;
  /** Active first, then out. */
  readonly obligations: readonly AppInvoiceObligation[];
  readonly openProformas: readonly AppOpenProforma[];
  readonly canSaveTerms: boolean;
  readonly canRemoveTerms: boolean;
  /**
   * Area 7: every return of it, of its own part and of its pro-formas' alike. One wholly of
   * pro-formas is read here only for these: its `amount` is then 0, and it takes no terms.
   */
  readonly returns: readonly AppReturnPart[];
  /** Newest first. */
  readonly history: readonly AppInvoiceHistoryEntry[];
}

/** What a save carries of the invoice as the page showed it, refused once either has changed. */
export interface AppInvoiceSeen {
  readonly reference: string;
  readonly version: number;
  readonly amount: number;
}

function toAppSalesInvoice(view: Partial<InvoiceListItemView>): AppSalesInvoice {
  return {
    reference: view.reference ?? '',
    inNosa: view.inNosa ?? false,
    number: view.number ?? null,
    date: view.date ?? null,
    customer: view.customer
      ? { detailCode: view.customer.detailCode ?? '', name: view.customer.name ?? null }
      : null,
    amount: view.amount ?? null,
    totalAmount: view.totalAmount ?? null,
    status: view.status ?? 'without-terms',
    stillOwed: view.stillOwed ?? null,
    flags: view.flags ?? [],
  };
}

function toAppInvoiceTerm(view: Partial<InvoiceTermView>): AppInvoiceTerm {
  return {
    title: view.title ?? '',
    amountKind: view.amountKind ?? 'fixed',
    amount: view.amount ?? null,
    methods: view.methods ?? [],
    dueBasis: view.dueBasis ?? 'after-invoice',
    dueDate: view.dueDate ?? null,
    dueDays: view.dueDays ?? null,
  };
}

function toAppInvoiceObligation(view: Partial<InvoiceObligationView>): AppInvoiceObligation {
  return {
    id: view.id ?? '',
    title: view.title ?? '',
    amount: view.amount ?? 0,
    dueDate: view.dueDate ?? '',
    methods: view.methods ?? [],
    state: view.state ?? 'active',
    settled: view.settled ?? 0,
    stillOwed: view.stillOwed ?? 0,
    settlements: (view.settlements ?? []).map((settlement) =>
      toAppObligationSettlement(settlement),
    ),
  };
}

function toAppOpenProforma(view: Partial<OpenProformaView>): AppOpenProforma {
  return {
    proformaReference: view.proformaReference ?? '',
    proformaNumber: view.proformaNumber ?? '',
    amount: view.amount ?? 0,
  };
}

function toAppHistoryEntry(view: Partial<InvoiceHistoryEntryView>): AppInvoiceHistoryEntry {
  return {
    action: view.action ?? 'register-terms',
    by: view.by ?? '',
    at: view.at ?? '',
    reason: view.reason ?? null,
  };
}

function toAppInvoiceDetail(view: Partial<InvoiceDetailView>): AppInvoiceDetail {
  return {
    ...toAppSalesInvoice(view),
    version: view.version ?? 0,
    terms: view.terms?.map((term) => toAppInvoiceTerm(term)) ?? null,
    obligations: (view.obligations ?? []).map((obligation) => toAppInvoiceObligation(obligation)),
    openProformas: (view.openProformas ?? []).map((proforma) => toAppOpenProforma(proforma)),
    canSaveTerms: view.canSaveTerms ?? false,
    canRemoveTerms: view.canRemoveTerms ?? false,
    returns: (view.returns ?? []).map((part) => toAppReturnPart(part)),
    history: (view.history ?? []).map((entry) => toAppHistoryEntry(entry)),
  };
}

/**
 * Finance area 3b's port onto the API: the sales invoices without a pro-forma, and the settlement
 * terms that make their firm obligations. Writes answer 204: the page reads the invoice again.
 */
@Injectable({ providedIn: 'root' })
export class InvoicesGateway {
  private readonly finance = inject(FinanceService);

  /** Newest first, those with terms included. */
  list(): Observable<AppSalesInvoice[]> {
    return this.finance
      .invoiceControllerList()
      .pipe(map((view) => (view.items ?? []).map((item) => toAppSalesInvoice(item))));
  }

  get(reference: string): Observable<AppInvoiceDetail> {
    return this.finance
      .invoiceControllerDetail(reference)
      .pipe(map((view) => toAppInvoiceDetail(view)));
  }

  /** Saves the whole set of terms; `reason` is `null` while none are in force. */
  saveTerms(
    seen: AppInvoiceSeen,
    terms: readonly AppInvoiceTermInput[],
    reason: string | null,
  ): Observable<void> {
    return this.finance
      .invoiceControllerSaveTerms(seen.reference, {
        expectedVersion: seen.version,
        expectedAmount: seen.amount,
        reason,
        terms: terms.map((term) => ({ ...term, methods: [...term.methods] })),
      })
      .pipe(map(() => undefined));
  }

  removeTerms(reference: string, version: number, reason: string): Observable<void> {
    return this.finance
      .invoiceControllerRemoveTerms(reference, { expectedVersion: version, reason })
      .pipe(map(() => undefined));
  }
}
