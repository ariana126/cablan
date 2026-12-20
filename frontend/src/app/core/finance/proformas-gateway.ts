import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FinanceService } from '../../api/finance/finance.service';
import { ProformaDetailView, ProformaMoveView, ProformaView } from '../../api/model';

/** A pro-forma's commercial status (finance area 1): awaiting while nobody has acted on it. */
export type AppProformaStatus = 'awaiting' | 'approved' | 'void' | 'closed';

/** What needs follow-up as of today in Tehran, in the API's order; the expiry two only while open. */
export type AppProformaFlag = 'expires-soon' | 'expired' | 'no-validity-date' | 'no-detail-code';

/** A status move, in the API's order. */
export type AppProformaMoveKind = 'approve' | 'step-back' | 'void' | 'close' | 'reopen';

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
  readonly move: AppProformaMoveKind;
  readonly fromStatus: AppProformaStatus;
  readonly toStatus: AppProformaStatus;
  /** The user's name, as it stood then. */
  readonly by: string;
  /** ISO instant. */
  readonly at: string;
  /** Every move's but an approval's. */
  readonly reason: string | null;
  /** An approval's only: ISO calendar date. */
  readonly approvalDate: string | null;
}

/** One pro-forma's page: the list's facts, the moves its status allows now, its history newest first. */
export interface AppProformaDetail extends AppProforma {
  readonly allowedMoves: readonly AppProformaMoveKind[];
  readonly history: readonly AppProformaMove[];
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

function toAppDetail(view: Partial<ProformaDetailView>): AppProformaDetail {
  return {
    ...toAppProforma(view),
    allowedMoves: view.allowedMoves ?? [],
    history: (view.history ?? []).map((move) => toAppMove(move)),
  };
}

/**
 * `/api/finance/proformas/**` — the System Admin's and the two sales roles'; 403 for anyone else,
 * 404 while finance is off, 503 `sales-data-unavailable` when Nosa cannot be read. A move answers
 * 204 and the caller reads the pro-forma again; its refusals are `features/finance/server-errors.ts`'.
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
}
