import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FinanceService } from '../../api/finance/finance.service';
import { FollowUpView } from '../../api/model';
import { AppCustomerAccountFlag } from './customer-accounts-gateway';
import { AppSalesPlanDecisionKind, AppSalesPlanRecord } from './sales-plan-gateway';

/** Why an item is followed up (finance area 8). */
export type AppFollowUpKind =
  | AppSalesPlanDecisionKind
  | Exclude<AppCustomerAccountFlag, 'customer-mismatch'>
  | 'invoice-to-convert'
  | 'invoice-without-terms'
  | 'expired-proforma'
  | 'expiring-proforma'
  | 'no-detail-code'
  | 'no-validity-date';

export interface AppFollowUp extends AppSalesPlanRecord {
  readonly kind: AppFollowUpKind;
  /** ISO calendar date; `null` for what has none. */
  readonly date: string | null;
  /** In Rial; 0 when what is wrong owes nothing. */
  readonly amount: number;
}

/**
 * `GET /api/finance/follow-ups` (finance area 8): everything somebody still has to act on, by kind
 * then date. Read-only: an item goes once what it names is put right where it links to.
 */
@Injectable({ providedIn: 'root' })
export class FollowUpsGateway {
  private readonly api = inject(FinanceService);

  list(): Observable<readonly AppFollowUp[]> {
    return this.api
      .followUpControllerList()
      .pipe(map((view) => (view.items ?? []).map(toAppFollowUp)));
  }
}

function toAppFollowUp(view: FollowUpView): AppFollowUp {
  return {
    kind: view.kind,
    date: view.date ?? null,
    amount: view.amount ?? 0,
    customer: view.customer
      ? { detailCode: view.customer.detailCode, name: view.customer.name ?? null }
      : null,
    title: view.title ?? '',
    proformaReference: view.proformaReference ?? null,
    invoiceReference: view.invoiceReference ?? null,
  };
}
