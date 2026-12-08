import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FinanceService } from '../../api/finance/finance.service';
import { ProformaView } from '../../api/model';

/** One pro-forma's customer: both halves `null` when its key matches no detail account in Nosa. */
export interface AppProformaCustomer {
  readonly detailCode: string | null;
  readonly name: string | null;
}

/** A series-20 pro-forma as Nosa holds it, read live (finance area 0, ADR 0012). */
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
  };
}

/**
 * `GET /api/finance/proformas` — the System Admin's and the two sales roles'; 403 for anyone else,
 * 404 while finance is off, 503 `sales-data-unavailable` when Nosa cannot be read.
 */
@Injectable({ providedIn: 'root' })
export class ProformasGateway {
  private readonly api = inject(FinanceService);

  /** Newest first, as the API orders them. */
  list(): Observable<AppProforma[]> {
    return this.api
      .proformaControllerList()
      .pipe(map((view) => (view?.items ?? []).map((item) => toAppProforma(item))));
  }
}
