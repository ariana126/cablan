import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FinanceService } from '../../api/finance/finance.service';
import {
  DeliveryView,
  ObligationView,
  ProformaDetailView,
  ProformaMoveView,
  ProformaView,
  SettlementTermView,
  SettlementTermsView,
} from '../../api/model';

/** A pro-forma's commercial status (finance area 1): awaiting while nobody has acted on it. */
export type AppProformaStatus = 'awaiting' | 'approved' | 'void' | 'closed';

/**
 * What needs follow-up as of today in Tehran, in the API's order; the expiry two only while open,
 * the two settlement ones (finance area 2) only while approved, and never both of those.
 */
export type AppProformaFlag =
  | 'expires-soon'
  | 'expired'
  | 'no-validity-date'
  | 'no-detail-code'
  | 'incomplete-terms'
  | 'obligations-mismatch';

/** A status move, in the API's order. */
export type AppProformaMoveKind = 'approve' | 'step-back' | 'void' | 'close' | 'reopen';

/** What a history entry records: a status move, or a save of its terms or deliveries (area 2). */
export type AppProformaHistoryKind =
  | AppProformaMoveKind
  | 'register-terms'
  | 'change-terms'
  | 'register-deliveries'
  | 'change-deliveries';

/** An agreed way of paying, in the order the page lists them. */
export type AppPaymentMethod = 'cash' | 'cheque' | 'credit' | 'goods';

/** A fixed Rial amount, a whole percentage of the final amount, or «الباقی» — what is left. */
export type AppAmountKind = 'fixed' | 'percentage' | 'remainder';

/** When a term falls due: a fixed date, or N days after the approval, a delivery or its invoice. */
export type AppDueBasis = 'date' | 'after-approval' | 'after-delivery' | 'after-invoice';

/** The moves that ask for a reason — every one but an approval. */
export type AppProformaReasonMove = Exclude<AppProformaMoveKind, 'approve'>;

/** One pro-forma's customer: both halves `null` when its key matches no detail account in Nosa. */
export interface AppProformaCustomer {
  readonly detailCode: string | null;
  readonly name: string | null;
}

/** A series-20 pro-forma as Nosa holds it, read live (finance area 0, ADR 0012), with its status. */
export interface AppProforma {
  /** The source's key — opaque, never parsed. */
  readonly reference: string;
  /** An identifier: kept in Latin digits. */
  readonly number: string;
  /** ISO calendar date, `YYYY-MM-DD`. */
  readonly date: string;
  /** ISO calendar date, or `null` when Nosa records no validity. */
  readonly validUntil: string | null;
  readonly customer: AppProformaCustomer;
  /** As Nosa stores it (Rial). */
  readonly finalAmount: number;
  readonly status: AppProformaStatus;
  /** ISO calendar date; kept while void or closed after an approval, cleared by a step back. */
  readonly approvalDate: string | null;
  readonly flags: readonly AppProformaFlag[];
}

/** One move of a pro-forma's history. */
export interface AppProformaMove {
  readonly move: AppProformaHistoryKind;
  readonly fromStatus: AppProformaStatus;
  readonly toStatus: AppProformaStatus;
  /** The user's name, as it stood then. */
  readonly by: string;
  /** ISO instant. */
  readonly at: string;
  /** Every move's but an approval's; a terms or deliveries save's once approved. */
  readonly reason: string | null;
  /** An approval's only: ISO calendar date. */
  readonly approvalDate: string | null;
}

/** One term as the user entered it, with what the server computed for it against today's amount. */
export interface AppSettlementTerm {
  /** Computed: «پیش‌پرداخت» (numbered when several), else «قسط n» in order — Latin digits. */
  readonly title: string;
  readonly prepayment: boolean;
  readonly amountKind: AppAmountKind;
  /** Rials for a fixed amount, the whole percentage for a percentage, `null` for the remainder. */
  readonly amount: number | null;
  /** In Rial; a remainder may be ≤ 0 once Nosa's amount fell. */
  readonly resolvedAmount: number;
  readonly methods: readonly AppPaymentMethod[];
  readonly dueBasis: AppDueBasis;
  /** A fixed date's: ISO calendar date. */
  readonly dueDate: string | null;
  /** Every other basis's: days after it. */
  readonly dueDays: number | null;
  /** The two delivery bases': the delivery's number. */
  readonly deliveryNumber: number | null;
  /** When it falls due, ISO; `null` while that cannot be computed. */
  readonly dueOn: string | null;
}

/** The pro-forma's terms, in the user's order, against Nosa's final amount now. */
export interface AppSettlementTerms {
  readonly terms: readonly AppSettlementTerm[];
  readonly total: number;
  readonly finalAmount: number;
  readonly complete: boolean;
}

/** One delivery of the schedule: its number never shifts; `date` is `null` while «نامشخص». */
export interface AppDelivery {
  readonly number: number;
  readonly date: string | null;
  readonly note: string | null;
}

/** Money the company counts on: firm from a prepayment term, forecast from the others. */
export interface AppObligation {
  readonly termTitle: string;
  readonly kind: 'firm' | 'forecast';
  readonly amount: number;
  /** ISO calendar date. */
  readonly dueDate: string;
  readonly methods: readonly AppPaymentMethod[];
  readonly state: 'active' | 'out';
  /** What took it out of the totals; `null` while active. */
  readonly outReason:
    'terms-changed' | 'delivery-date-changed' | 'stepped-back' | 'voided' | 'closed' | null;
  readonly outAt: string | null;
}

/**
 * One pro-forma's page: the list's facts, the moves its status allows now, its history newest
 * first, and (area 2) its terms, deliveries and obligations, the record's version every write
 * sends back, and the payment text Nosa holds for it.
 */
export interface AppProformaDetail extends AppProforma {
  readonly allowedMoves: readonly AppProformaMoveKind[];
  readonly history: readonly AppProformaMove[];
  readonly version: number;
  readonly nosaPaymentMethod: string | null;
  readonly nosaDescription: string | null;
  /** `null` while no terms were ever saved. */
  readonly settlementTerms: AppSettlementTerms | null;
  /** Sorted by number. */
  readonly deliveries: readonly AppDelivery[];
  /** Active first, then out. */
  readonly obligations: readonly AppObligation[];
}

/** One term as a save sends it; fields its basis or kind doesn't use are `null`. */
export interface AppSettlementTermInput {
  readonly prepayment: boolean;
  readonly amountKind: AppAmountKind;
  readonly amount: number | null;
  readonly methods: readonly AppPaymentMethod[];
  readonly dueBasis: AppDueBasis;
  readonly dueDate: string | null;
  readonly dueDays: number | null;
  readonly deliveryNumber: number | null;
}

function toAppProforma(view: Partial<ProformaView>): AppProforma {
  return {
    reference: view.reference ?? '',
    number: view.number ?? '',
    date: view.date ?? '',
    validUntil: view.validUntil ?? null,
    customer: {
      detailCode: view.customer?.detailCode ?? null,
      name: view.customer?.name ?? null,
    },
    finalAmount: view.finalAmount ?? 0,
    status: view.status ?? 'awaiting',
    approvalDate: view.approvalDate ?? null,
    flags: view.flags ?? [],
  };
}

function toAppMove(view: Partial<ProformaMoveView>): AppProformaMove {
  return {
    move: view.move ?? 'approve',
    fromStatus: view.fromStatus ?? 'awaiting',
    toStatus: view.toStatus ?? 'awaiting',
    by: view.by ?? '',
    at: view.at ?? '',
    reason: view.reason ?? null,
    approvalDate: view.approvalDate ?? null,
  };
}

function toAppTerm(view: Partial<SettlementTermView>): AppSettlementTerm {
  return {
    title: view.title ?? '',
    prepayment: view.prepayment ?? false,
    amountKind: view.amountKind ?? 'fixed',
    amount: view.amount ?? null,
    resolvedAmount: view.resolvedAmount ?? 0,
    methods: view.methods ?? [],
    dueBasis: view.dueBasis ?? 'date',
    dueDate: view.dueDate ?? null,
    dueDays: view.dueDays ?? null,
    deliveryNumber: view.deliveryNumber ?? null,
    dueOn: view.dueOn ?? null,
  };
}

function toAppTerms(
  view: Partial<SettlementTermsView> | null | undefined,
): AppSettlementTerms | null {
  if (!view) {
    return null;
  }
  return {
    terms: (view.terms ?? []).map((term) => toAppTerm(term)),
    total: view.total ?? 0,
    finalAmount: view.finalAmount ?? 0,
    complete: view.complete ?? false,
  };
}

function toAppDelivery(view: Partial<DeliveryView>): AppDelivery {
  return { number: view.number ?? 0, date: view.date ?? null, note: view.note ?? null };
}

function toAppObligation(view: Partial<ObligationView>): AppObligation {
  return {
    termTitle: view.termTitle ?? '',
    kind: view.kind ?? 'forecast',
    amount: view.amount ?? 0,
    dueDate: view.dueDate ?? '',
    methods: view.methods ?? [],
    state: view.state ?? 'active',
    outReason: view.outReason ?? null,
    outAt: view.outAt ?? null,
  };
}

function toAppDetail(view: Partial<ProformaDetailView>): AppProformaDetail {
  return {
    ...toAppProforma(view),
    allowedMoves: view.allowedMoves ?? [],
    history: (view.history ?? []).map((move) => toAppMove(move)),
    version: view.version ?? 0,
    nosaPaymentMethod: view.nosaPaymentMethod ?? null,
    nosaDescription: view.nosaDescription ?? null,
    settlementTerms: toAppTerms(view.settlementTerms),
    deliveries: (view.deliveries ?? []).map((delivery) => toAppDelivery(delivery)),
    obligations: (view.obligations ?? []).map((obligation) => toAppObligation(obligation)),
  };
}

/**
 * `/api/finance/proformas/**` — the System Admin's and the two sales roles'; 403 for anyone else,
 * 404 while finance is off, 503 `sales-data-unavailable` when Nosa cannot be read. A move answers
 * 204 and the caller reads the pro-forma again; its refusals are `features/finance/server-errors.ts`'.
 * A save of the terms or the deliveries (area 2) sends the `version` the page read, so a write
 * someone else made meanwhile is refused (409 `proforma-changed`) rather than overwritten.
 */
@Injectable({ providedIn: 'root' })
export class ProformasGateway {
  private readonly api = inject(FinanceService);

  /** Newest first, as the API orders them, every status (the page filters). */
  list(): Observable<AppProforma[]> {
    return this.api
      .proformaControllerList()
      .pipe(map((view) => (view?.items ?? []).map((item) => toAppProforma(item))));
  }

  /** 404 `proforma-not-found` when the reference is not in the sales data now. */
  get(reference: string): Observable<AppProformaDetail> {
    return this.api.proformaControllerDetail(reference).pipe(map((view) => toAppDetail(view)));
  }

  /** `approvalDate` an ISO calendar date, not after today nor before the pro-forma's own date. */
  approve(
    reference: string,
    expectedStatus: AppProformaStatus,
    approvalDate: string,
  ): Observable<void> {
    return this.api.proformaControllerApprove(reference, { expectedStatus, approvalDate });
  }

  moveWithReason(
    reference: string,
    move: AppProformaReasonMove,
    expectedStatus: AppProformaStatus,
    reason: string,
  ): Observable<void> {
    const body = { expectedStatus, reason };
    switch (move) {
      case 'step-back':
        return this.api.proformaControllerStepBack(reference, body);
      case 'void':
        return this.api.proformaControllerVoiding(reference, body);
      case 'close':
        return this.api.proformaControllerClosure(reference, body);
      case 'reopen':
        return this.api.proformaControllerReopening(reference, body);
    }
  }

  /** At least one term; `reason` required (not blank) once approved, ignored while awaiting. */
  saveSettlementTerms(
    reference: string,
    expectedVersion: number,
    terms: readonly AppSettlementTermInput[],
    reason: string | null,
  ): Observable<void> {
    return this.api.proformaControllerSaveSettlementTerms(reference, {
      expectedVersion,
      reason,
      terms: terms.map((term) => ({ ...term, methods: [...term.methods] })),
    });
  }

  /** Every delivery of the schedule (`[]` for none); `reason` as for the terms. */
  saveDeliveries(
    reference: string,
    expectedVersion: number,
    deliveries: readonly AppDelivery[],
    reason: string | null,
  ): Observable<void> {
    return this.api.proformaControllerSaveDeliveries(reference, {
      expectedVersion,
      reason,
      deliveries: deliveries.map((delivery) => ({ ...delivery })),
    });
  }
}
