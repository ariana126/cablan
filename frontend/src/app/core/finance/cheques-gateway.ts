import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FinanceService } from '../../api/finance/finance.service';
import { ChequeListItemView, ChequeListView } from '../../api/model';
import { AppBouncedChequeFlag, AppChequeState } from './customer-accounts-gateway';
import { AppSalesPlanCustomer } from './sales-plan-gateway';

/** A cheque received from a customer since the start date (finance area 8). Dates are ISO calendar dates. */
export interface AppCheque {
  readonly reference: string;
  readonly number: string;
  readonly customer: AppSalesPlanCustomer;
  readonly receivedOn: string;
  readonly dueDate: string;
  /** In Rial, as is `unallocated`: the part that settles nothing yet, 0 for one set aside. */
  readonly amount: number;
  readonly unallocated: number;
  readonly state: AppChequeState;
  /** The day it last bounced, also once it has been sent out again. */
  readonly bouncedOn: string | null;
  /** Taken out of the sales process on the customer's account. */
  readonly setAside: boolean;
  /** Set while a bounced one still settles something. */
  readonly flag: AppBouncedChequeFlag | null;
}

export interface AppChequeList {
  /** The finance start date: a cheque received before it is not here. */
  readonly receivedFrom: string;
  /** Today in Tehran, where the list opens. */
  readonly today: string;
  /** Cheque lines that do not add up with their voucher's cheques, so are left out. */
  readonly mismatchedLines: { readonly count: number; readonly amount: number };
  /** By due date. */
  readonly items: readonly AppCheque[];
}

/** `GET /api/finance/cheques` (finance area 8). Read-only. */
@Injectable({ providedIn: 'root' })
export class ChequesGateway {
  private readonly api = inject(FinanceService);

  list(): Observable<AppChequeList> {
    return this.api.chequeControllerList().pipe(map(toAppChequeList));
  }
}

function toAppChequeList(view: Partial<ChequeListView>): AppChequeList {
  return {
    receivedFrom: view.receivedFrom ?? '',
    today: view.today ?? '',
    mismatchedLines: {
      count: view.mismatchedLines?.count ?? 0,
      amount: view.mismatchedLines?.amount ?? 0,
    },
    items: (view.items ?? []).map(toAppCheque),
  };
}

function toAppCheque(view: ChequeListItemView): AppCheque {
  return {
    reference: view.reference,
    number: view.number,
    customer: { detailCode: view.customer.detailCode, name: view.customer.name ?? null },
    receivedOn: view.receivedOn,
    dueDate: view.dueDate,
    amount: view.amount ?? 0,
    unallocated: view.unallocated ?? 0,
    state: view.state,
    bouncedOn: view.bouncedOn ?? null,
    setAside: view.setAside ?? false,
    flag: view.flag ?? null,
  };
}
