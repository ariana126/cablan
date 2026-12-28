import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FinanceService } from '../../api/finance/finance.service';
import {
  ReceiptTriageHistoryEntryView,
  ReceiptTriageListView,
  ReceiptTriageRowView,
} from '../../api/model';

/** What the triage says of a receipt: nothing yet, allocated to sales, or set aside. */
export type AppReceiptState = 'pending' | 'to-sales' | 'set-aside';

/** A customer's receipt as the triage lists it: a ledger line, or a split cheque on its own. */
export interface AppTriageReceipt {
  /** Nosa's key, opaque; sent back in a decision, with the detail code. */
  readonly receipt: string;
  /** An identifier: Latin digits. */
  readonly voucherNumber: string;
  /** ISO calendar date; for a cheque, the day it was received. */
  readonly date: string;
  readonly detailCode: string;
  readonly customerName: string;
  readonly kind: 'cheque' | 'cash';
  /** `null` for a split cheque, or none. */
  readonly description: string | null;
  /** An identifier. `null` for cash, and for a cheque line that doesn't add up to its cheques. */
  readonly chequeNumber: string | null;
  /** ISO calendar date. */
  readonly chequeDueDate: string | null;
  /** In Rial. */
  readonly amount: number;
  readonly state: AppReceiptState;
  /** The latest decision's. */
  readonly reason: string | null;
  /** The **customer's account's**: a decision on one receipt moves it on every row of the customer. */
  readonly version: number;
}

export interface AppReceiptTriage {
  /** Newest first. */
  readonly rows: readonly AppTriageReceipt[];
  /** Of the pending ones among `rows`. */
  readonly pendingTotal: { readonly count: number; readonly amount: number };
}

export interface AppReceiptTriageFilter {
  readonly state: AppReceiptState | 'all';
  /** ISO calendar date; `null` for any day. */
  readonly date: string | null;
}

/** One decision on a receipt. */
export interface AppTriageDecision {
  /** The user's name, as it stood then. */
  readonly by: string;
  /** ISO instant. */
  readonly at: string;
  readonly kind: Exclude<AppReceiptState, 'pending'>;
  readonly reason: string | null;
}

/** What names a receipt and the state it was seen in. */
type SeenReceipt = Pick<AppTriageReceipt, 'detailCode' | 'receipt' | 'version'>;

/**
 * `/api/finance/receipt-triage/**`: the treasurer's and the System Admin's; 403 for anyone else. A
 * decision answers 204, and the list must be read again before the next one on the same customer.
 * Refusals are `features/finance/server-errors.ts`'.
 */
@Injectable({ providedIn: 'root' })
export class ReceiptTriageGateway {
  private readonly api = inject(FinanceService);

  list({ state, date }: AppReceiptTriageFilter): Observable<AppReceiptTriage> {
    return this.api
      .receiptTriageControllerList({ state, ...(date === null ? {} : { date }) })
      .pipe(map(toAppTriage));
  }

  /** Newest first. Read from Cablan alone, so it works while Nosa is out of reach. */
  history({
    detailCode,
    receipt,
  }: Pick<SeenReceipt, 'detailCode' | 'receipt'>): Observable<AppTriageDecision[]> {
    return this.api
      .receiptTriageControllerHistory({ detailCode, receipt })
      .pipe(map((entries) => (entries ?? []).map(toAppDecision)));
  }

  /** `reason` is needed for a receipt that is set aside. */
  allocateToSales(seen: SeenReceipt, reason?: string): Observable<void> {
    return this.api.receiptTriageControllerAllocateToSales({
      ...bodyOf(seen),
      ...(reason === undefined ? {} : { reason }),
    });
  }

  setAside(seen: SeenReceipt, reason: string): Observable<void> {
    return this.api.receiptTriageControllerSetAside({ ...bodyOf(seen), reason });
  }
}

function bodyOf({ detailCode, receipt, version }: SeenReceipt): SeenReceipt {
  return { detailCode, receipt, version };
}

function toAppTriage(view: Partial<ReceiptTriageListView>): AppReceiptTriage {
  return {
    rows: (view.rows ?? []).map(toAppTriageReceipt),
    pendingTotal: {
      count: view.pendingTotal?.count ?? 0,
      amount: view.pendingTotal?.amount ?? 0,
    },
  };
}

function toAppTriageReceipt(view: ReceiptTriageRowView): AppTriageReceipt {
  return {
    receipt: view.receipt,
    voucherNumber: view.voucherNumber,
    date: view.date,
    detailCode: view.detailCode,
    customerName: view.customerName,
    kind: view.kind,
    description: view.description ?? null,
    chequeNumber: view.chequeNumber ?? null,
    chequeDueDate: view.chequeDueDate ?? null,
    amount: view.amount,
    state: view.state,
    reason: view.reason ?? null,
    version: view.version,
  };
}

function toAppDecision(view: ReceiptTriageHistoryEntryView): AppTriageDecision {
  return { by: view.by, at: view.at, kind: view.kind, reason: view.reason ?? null };
}
