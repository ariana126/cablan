import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FinanceService } from '../../api/finance/finance.service';
import {
  SalesPlanAmountsView,
  SalesPlanControllerPlanParams,
  SalesPlanCustomerView,
  SalesPlanDecisionView,
  SalesPlanEntryView,
  SalesPlanView,
} from '../../api/model';
import { AppBouncedChequeFlag, AppChequeState } from './customer-accounts-gateway';
import { AppDocumentReturnFlag } from './return-part';

/** A row per Jalali month, or per day. */
export type AppSalesPlanPeriod = 'month' | 'day';

/** The four columns whose figures are made of records (finance area 6). */
export type AppSalesPlanColumn = 'received' | 'cheques' | 'firm' | 'forecast';

/** In Rial; `unallocated` is a part of `received` and `cheques`, not an addition to them. */
export interface AppSalesPlanAmounts extends Readonly<Record<AppSalesPlanColumn, number>> {
  readonly unallocated: number;
}

/** One period of the range, empty or not. Both ends are ISO calendar dates. */
export interface AppSalesPlanRow extends AppSalesPlanAmounts {
  readonly from: string;
  readonly to: string;
}

export interface AppSalesPlanCustomer {
  readonly detailCode: string;
  /** As Nosa names the customer now; `null` when it names it nowhere. */
  readonly name: string | null;
}

/** What an entry and a decision share: whose it is, what it is, and where it is followed up. */
export interface AppSalesPlanRecord {
  /** `null` for a pro-forma with no detail code. */
  readonly customer: AppSalesPlanCustomer | null;
  readonly title: string;
  /** `null` for a receipt, an invoice's own, and a pro-forma Nosa no longer holds. */
  readonly proformaReference: string | null;
  /** Area 3b: the invoice whose own terms it came from, also once Nosa no longer holds it. */
  readonly invoiceReference: string | null;
}

/** A receipt, a cheque or an obligation counted in the plan, on its date. */
export interface AppSalesPlanEntry extends AppSalesPlanRecord {
  readonly column: AppSalesPlanColumn;
  /** ISO calendar date. */
  readonly date: string;
  readonly amount: number;
  readonly unallocated: number;
  /** `null` for anything but a cheque. */
  readonly chequeState: AppChequeState | null;
}

/** Why an amount is left out of the plan until somebody decides on it. */
export type AppSalesPlanDecisionKind =
  | 'overdue-firm'
  | 'overdue-forecast'
  | AppBouncedChequeFlag
  | 'cheque-mismatch'
  | 'receipt-mismatch'
  | 'proforma-mismatch'
  | 'proforma-missing'
  | 'incomplete-terms'
  | 'sales-invoice-mismatch'
  | AppDocumentReturnFlag;

export interface AppSalesPlanDecision extends AppSalesPlanRecord {
  readonly kind: AppSalesPlanDecisionKind;
  /** ISO calendar date; `null` for what has none. */
  readonly dueDate: string | null;
  readonly amount: number;
}

/** Received money that settles nothing yet, in Rial, whatever the range. */
export interface AppSalesPlanWaiting {
  readonly unallocated: number;
  readonly credit: number;
}

/**
 * What the plan cannot see: the invoices with a part no pro-forma stands behind and no settlement
 * terms of their own (area 3b) — only the chosen customer's, with one chosen.
 */
export interface AppInvoicesWithoutTerms {
  readonly count: number;
  readonly amount: number;
}

/** The sales cash plan: the periods and everything their figures are made of, from one read. */
export interface AppSalesPlan {
  readonly by: AppSalesPlanPeriod;
  /** The range as applied, ISO calendar dates: whole Jalali months by month. */
  readonly from: string;
  readonly to: string;
  /** The last entry's date, whatever the range; `null` with none. */
  readonly dataUntil: string | null;
  readonly rows: readonly AppSalesPlanRow[];
  /** Over the range. */
  readonly totals: AppSalesPlanAmounts;
  /** Those in the range, by date. */
  readonly entries: readonly AppSalesPlanEntry[];
  /** Whatever the range, by kind. */
  readonly decisions: readonly AppSalesPlanDecision[];
  readonly waiting: AppSalesPlanWaiting;
  readonly invoicesWithoutTerms: AppInvoicesWithoutTerms;
  /** Every customer with anything in the plan, whichever was asked for. */
  readonly customers: readonly AppSalesPlanCustomer[];
}

/** What to read; `null` leaves the choice to the API's default. */
export interface AppSalesPlanQuery {
  readonly by: AppSalesPlanPeriod;
  /** ISO calendar date. */
  readonly from: string | null;
  readonly to: string | null;
  readonly detailCode: string | null;
}

/** `GET /api/finance/sales-plan` (finance area 6). Read-only: the plan records nothing. */
@Injectable({ providedIn: 'root' })
export class SalesPlanGateway {
  private readonly api = inject(FinanceService);

  plan(query: AppSalesPlanQuery): Observable<AppSalesPlan> {
    return this.api.salesPlanControllerPlan(toParams(query)).pipe(map(toAppSalesPlan));
  }
}

function toParams({ by, from, to, detailCode }: AppSalesPlanQuery): SalesPlanControllerPlanParams {
  return {
    by,
    ...(from === null ? {} : { from }),
    ...(to === null ? {} : { to }),
    ...(detailCode === null ? {} : { detailCode }),
  };
}

function toAppSalesPlan(view: Partial<SalesPlanView>): AppSalesPlan {
  return {
    by: view.by ?? 'month',
    from: view.from ?? '',
    to: view.to ?? '',
    dataUntil: view.dataUntil ?? null,
    rows: (view.rows ?? []).map((row) => ({
      from: row.from ?? '',
      to: row.to ?? '',
      ...toAppAmounts(row),
    })),
    totals: toAppAmounts(view.totals ?? {}),
    entries: (view.entries ?? []).map(toAppEntry),
    decisions: (view.decisions ?? []).map(toAppDecision),
    waiting: {
      unallocated: view.waiting?.unallocated ?? 0,
      credit: view.waiting?.credit ?? 0,
    },
    invoicesWithoutTerms: {
      count: view.invoicesWithoutTerms?.count ?? 0,
      amount: view.invoicesWithoutTerms?.amount ?? 0,
    },
    customers: (view.customers ?? []).map(toAppCustomer),
  };
}

function toAppAmounts(view: Partial<SalesPlanAmountsView>): AppSalesPlanAmounts {
  return {
    received: view.received ?? 0,
    cheques: view.cheques ?? 0,
    firm: view.firm ?? 0,
    forecast: view.forecast ?? 0,
    unallocated: view.unallocated ?? 0,
  };
}

function toAppCustomer(view: Partial<SalesPlanCustomerView>): AppSalesPlanCustomer {
  return { detailCode: view.detailCode ?? '', name: view.name ?? null };
}

function toAppRecord(
  view: Partial<
    Pick<SalesPlanEntryView, 'customer' | 'title' | 'proformaReference' | 'invoiceReference'>
  >,
): AppSalesPlanRecord {
  return {
    customer: view.customer ? toAppCustomer(view.customer) : null,
    title: view.title ?? '',
    proformaReference: view.proformaReference ?? null,
    invoiceReference: view.invoiceReference ?? null,
  };
}

function toAppEntry(view: SalesPlanEntryView): AppSalesPlanEntry {
  return {
    ...toAppRecord(view),
    column: view.column,
    date: view.date ?? '',
    amount: view.amount ?? 0,
    unallocated: view.unallocated ?? 0,
    chequeState: view.chequeState ?? null,
  };
}

function toAppDecision(view: SalesPlanDecisionView): AppSalesPlanDecision {
  return {
    ...toAppRecord(view),
    kind: view.kind,
    dueDate: view.dueDate ?? null,
    amount: view.amount ?? 0,
  };
}
