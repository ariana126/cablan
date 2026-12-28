import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FinanceService } from '../../api/finance/finance.service';
import {
  AccountEntryView,
  AccountObligationView,
  CustomerAccountListItemView,
  CustomerAccountView,
  CustomerStatementView,
  ObligationRefView,
  ReceiptView,
  SettlementView,
  StatementRowView,
  StatementTotalsView,
} from '../../api/model';
import { AppPaymentMethod, AppProformaRef, toAppProformaRef } from './proformas-gateway';
import { AppReceiptRef, toAppReceiptRef } from './receipt-ref';
import {
  AppReturnDecision,
  AppReturnFlag,
  AppReturnPart,
  AppSalesReturnRef,
  toAppReturnPart,
  toAppSalesReturnRef,
} from './return-part';

/**
 * A bounced cheque something is still settled from (finance area 5): nothing decided about this
 * bounce yet, or left awaiting collection. One cheque raises one of the two.
 */
export type AppBouncedChequeFlag = 'bounced-cheque' | 'bounced-cheque-awaiting';

/** What needs follow-up on a customer's account, in the API's fixed order. */
export type AppCustomerAccountFlag =
  | 'unallocated-receipt'
  | 'cheque-mismatch'
  | 'receipt-mismatch'
  | 'customer-mismatch'
  | AppBouncedChequeFlag
  | AppReturnFlag;

/** What needs follow-up on one receipt, in the API's fixed order. */
export type AppReceiptFlag = 'cheque-mismatch' | 'receipt-mismatch' | AppBouncedChequeFlag;

/** One customer of the list: who it is, and what its account holds now (finance area 4). */
export interface AppCustomerAccountSummary {
  /** The account's key: the customer's detail code (it holds `/`, «02/1/002»). */
  readonly detailCode: string;
  /** As Nosa names the customer now; `null` when Nosa names it nowhere. */
  readonly name: string | null;
  /** In Rial: what its receipts still have to give. */
  readonly unallocated: number;
  readonly creditBalance: number;
  /** In Rial: what the firm obligations of its pro-formas still owe. */
  readonly firmOutstanding: number;
  readonly flags: readonly AppCustomerAccountFlag[];
}

/** What became of a split cheque, read from its moves in Nosa (finance area 5). */
export type AppChequeState =
  'in-hand' | 'passed-on' | 'in-collection' | 'cashed' | 'bounced' | 'handed-back';

/** A split cheque's own facts. */
export interface AppReceiptCheque {
  /** An identifier: Latin digits. */
  readonly number: string;
  readonly bank: string | null;
  /** ISO calendar date. */
  readonly dueDate: string;
  readonly state: AppChequeState;
  /** ISO calendar date of the bounce in force; `null` when it never bounced or was cashed since. */
  readonly bouncedOn: string | null;
}

/**
 * One receipt of the account, allocated to sales by the triage: a ledger line or a split cheque as
 * Nosa holds it now, with what Cablan settled from it. A receipt Nosa no longer holds has no kind,
 * date, voucher, amount or cheque (`inNosa: false`).
 */
export interface AppReceipt {
  readonly reference: string;
  readonly kind: 'cheque' | 'cash' | null;
  readonly inNosa: boolean;
  /** ISO calendar date. */
  readonly date: string | null;
  /** An identifier: Latin digits. */
  readonly voucherNumber: string | null;
  /** `null` for a split cheque, or none. */
  readonly description: string | null;
  readonly cheque: AppReceiptCheque | null;
  readonly amount: number | null;
  readonly allocated: number;
  readonly toCredit: number;
  readonly unallocated: number;
  readonly flags: readonly AppReceiptFlag[];
  readonly canAllocate: boolean;
  readonly canMoveToCredit: boolean;
  /** A bounced cheque something is settled from (area 5): all of it can be undone at once. */
  readonly canReturnToUnpaid: boolean;
  /** The same, not yet left awaiting collection for this bounce. */
  readonly canAwaitCollection: boolean;
}

/**
 * A firm obligation as an account refers to it: a pro-forma's, (area 3b) an invoice's own, or an
 * opening one, owed from before finance's start date. One of the two references is set for the
 * first two; an opening one has neither, so ask `opening`, never the references.
 */
export interface AppObligationRef {
  readonly proformaReference: string | null;
  /** An identifier: Latin digits; `null` once Nosa no longer holds the pro-forma. */
  readonly proformaNumber: string | null;
  readonly invoiceReference: string | null;
  /** An identifier: Latin digits; `null` once Nosa no longer holds the invoice. */
  readonly invoiceNumber: string | null;
  readonly obligationId: string;
  /** Its term's title, with « فاکتور <number>» when it came from an invoice. */
  readonly title: string;
  readonly opening: boolean;
  /** ISO calendar date, also once undone; `null` for any obligation but an opening one. */
  readonly openingDueDate: string | null;
}

/** A firm obligation of the customer's pro-formas or invoices, and how much of it is settled. */
export interface AppAccountObligation extends AppObligationRef {
  readonly amount: number;
  /** ISO calendar date. */
  readonly dueDate: string;
  readonly methods: readonly AppPaymentMethod[];
  readonly settled: number;
  /** Area 7b: what its pro-forma's close released, no longer owed. */
  readonly released: number;
  readonly stillOwed: number;
}

/** Finance area 8: an obligation as the account's statement lists it, firm or still a forecast. */
export interface AppStatementRow extends AppAccountObligation {
  readonly kind: 'firm' | 'forecast';
  /** `settled` once nothing is owed; else `overdue` when it was due before today. */
  readonly state: 'open' | 'overdue' | 'settled';
  /** `false` when no total counts it: its document is another customer's now, or not in Nosa. */
  readonly counted: boolean;
}

/** In Rial. */
export interface AppStatementTotals {
  readonly amount: number;
  readonly settled: number;
  readonly released: number;
  readonly stillOwed: number;
  readonly overdue: number;
}

/** Everything the customer owes or is expected to, by due date, the two kinds totalled apart. */
export interface AppCustomerStatement {
  readonly rows: readonly AppStatementRow[];
  readonly firm: AppStatementTotals;
  readonly forecast: AppStatementTotals;
  /** The customer's invoices no terms were recorded for, so owed but in no row. */
  readonly invoicesWithoutTerms: { readonly count: number; readonly amount: number };
}

/** The settlements undone one by one. */
export type AppUndoableSettlementKind = 'allocation' | 'credit-move' | 'credit-spend';

/**
 * What settles an obligation or gives credit. A return's decision (area 7) makes the next two — what
 * it took off an obligation, what it gave as credit — and they are undone only with the decision; a
 * pro-forma's close (area 7b) the last, what it released, undone only by its reopening.
 */
export type AppSettlementKind = AppUndoableSettlementKind | 'return' | 'return-credit' | 'release';

/** An active settlement: a receipt allocated or moved to credit, credit spent, or a return's share. */
export interface AppSettlement {
  readonly id: string;
  readonly kind: AppSettlementKind;
  readonly amount: number;
  /** ISO instant. */
  readonly at: string;
  readonly by: string;
  /** An allocation's and a move to credit's. */
  readonly receipt: AppReceiptRef | null;
  /** An allocation's, a credit spend's, a return's and a release's. */
  readonly obligation: AppObligationRef | null;
  /** A return's and a return credit's. */
  readonly salesReturn: AppSalesReturnRef | null;
}

/** A settlement undone on its own: not a return's nor a release, undone with what made them. */
export type AppUndoableSettlement = AppSettlement & { readonly kind: AppUndoableSettlementKind };

export function isUndoableSettlement(
  settlement: AppSettlement,
): settlement is AppUndoableSettlement {
  return (
    settlement.kind === 'allocation' ||
    settlement.kind === 'credit-move' ||
    settlement.kind === 'credit-spend'
  );
}

export type AppAccountAction =
  | 'allocate'
  | 'undo-allocation'
  | 'move-to-credit'
  | 'undo-credit-move'
  | 'spend-credit'
  | 'undo-credit-spend'
  | 'set-opening-credit'
  | 'return-cheque'
  | 'await-cheque'
  | 'decide-return'
  | 'undo-return'
  | 'free-proforma'
  | 'undo-release'
  | 'record-opening-obligation'
  | 'undo-opening-obligation';

/** One row of the account's history (a write of several rows is several entries). */
export interface AppAccountEntry {
  readonly action: AppAccountAction;
  /** The user's name, as it stood then. */
  readonly by: string;
  /** ISO instant. */
  readonly at: string;
  readonly reason: string | null;
  /** In Rial; an opening credit's is the new one. */
  readonly amount: number | null;
  readonly receipt: AppReceiptRef | null;
  readonly obligation: AppObligationRef | null;
  /** A return's decision and its undo name it (area 7). */
  readonly salesReturn: AppSalesReturnRef | null;
  /** The pro-forma ended or reopened, of a `free-proforma` or an `undo-release` (area 7b). */
  readonly proforma: AppProformaRef | null;
}

/** One customer's account page: the list's figures and everything behind them. */
export interface AppCustomerAccount extends AppCustomerAccountSummary {
  /** Its number of writes; every write sends it back as `expectedVersion`. */
  readonly version: number;
  readonly openingCredit: number;
  /** By date, newest first; the ones Nosa no longer holds last. */
  readonly receipts: readonly AppReceipt[];
  /** By due date, then pro-forma number. */
  /** The firm ones: what a receipt or the credit may settle. */
  readonly obligations: readonly AppAccountObligation[];
  /** Finance area 8. */
  readonly statement: AppCustomerStatement;
  /** Newest first. */
  readonly settlements: readonly AppSettlement[];
  /** Area 7: newest first, those Nosa no longer holds last. */
  readonly returns: readonly AppReturnPart[];
  /** Newest first. */
  readonly history: readonly AppAccountEntry[];
}

/** The account as the page read it — what every write names. */
export interface AppAccountSeen {
  readonly detailCode: string;
  readonly expectedVersion: number;
}

/**
 * An amount put on one obligation, by an allocation or a credit spend. The obligation is named with
 * exactly one of its pro-forma, (area 3b) its invoice, or `opening`: the account's own.
 */
export type AppSettlementRow = {
  readonly obligationId: string;
  readonly amount: number;
} & (
  | {
      readonly proformaReference: string;
      readonly invoiceReference?: never;
      readonly opening?: never;
    }
  | {
      readonly invoiceReference: string;
      readonly proformaReference?: never;
      readonly opening?: never;
    }
  | {
      readonly opening: true;
      readonly proformaReference?: never;
      readonly invoiceReference?: never;
    }
);

/** One debt from before finance's start date, as it is recorded. */
export interface AppOpeningObligationInput {
  /** In Rial, a whole number above 0. */
  readonly amount: number;
  /** ISO calendar date. */
  readonly dueDate: string;
}

/** A return's decision as it is sent (area 7); a row of 0 is left out, `forecast` when none is asked. */
export interface AppReturnDecisionInput {
  readonly partReference: string;
  /** The return's amount as the page showed it. */
  readonly expectedAmount: number;
  readonly rows: readonly { readonly obligationId: string; readonly amount: number }[];
  readonly forecast?: {
    readonly amount: number;
    /** ISO calendar date. */
    readonly date: string;
    readonly expectedProformaVersion: number;
  };
}

function toAppSummary(view: Partial<CustomerAccountListItemView>): AppCustomerAccountSummary {
  return {
    detailCode: view.detailCode ?? '',
    name: view.name ?? null,
    unallocated: view.unallocated ?? 0,
    creditBalance: view.creditBalance ?? 0,
    firmOutstanding: view.firmOutstanding ?? 0,
    flags: view.flags ?? [],
  };
}

function toAppReceipt(view: Partial<ReceiptView>): AppReceipt {
  return {
    reference: view.reference ?? '',
    kind: view.kind ?? null,
    inNosa: view.inNosa ?? true,
    date: view.date ?? null,
    voucherNumber: view.voucherNumber ?? null,
    description: view.description ?? null,
    cheque: view.cheque
      ? {
          number: view.cheque.number ?? '',
          bank: view.cheque.bank ?? null,
          dueDate: view.cheque.dueDate ?? '',
          state: view.cheque.state ?? 'in-hand',
          bouncedOn: view.cheque.bouncedOn ?? null,
        }
      : null,
    amount: view.amount ?? null,
    allocated: view.allocated ?? 0,
    toCredit: view.toCredit ?? 0,
    unallocated: view.unallocated ?? 0,
    flags: view.flags ?? [],
    canAllocate: view.canAllocate ?? false,
    canMoveToCredit: view.canMoveToCredit ?? false,
    canReturnToUnpaid: view.canReturnToUnpaid ?? false,
    canAwaitCollection: view.canAwaitCollection ?? false,
  };
}

function toAppObligationRef(
  view: Partial<ObligationRefView> | null | undefined,
): AppObligationRef | null {
  if (!view) {
    return null;
  }
  return toRef(view);
}

function toRef(view: Partial<ObligationRefView>): AppObligationRef {
  return {
    proformaReference: view.proformaReference ?? null,
    proformaNumber: view.proformaNumber ?? null,
    invoiceReference: view.invoiceReference ?? null,
    invoiceNumber: view.invoiceNumber ?? null,
    obligationId: view.obligationId ?? '',
    title: view.title ?? '',
    opening: view.opening ?? false,
    openingDueDate: view.openingDueDate ?? null,
  };
}

function toAppAccountObligation(view: Partial<AccountObligationView>): AppAccountObligation {
  return {
    ...toRef(view),
    amount: view.amount ?? 0,
    dueDate: view.dueDate ?? '',
    methods: view.methods ?? [],
    settled: view.settled ?? 0,
    released: view.released ?? 0,
    stillOwed: view.stillOwed ?? 0,
  };
}

function toAppSettlement(view: Partial<SettlementView>): AppSettlement {
  return {
    id: view.id ?? '',
    kind: view.kind ?? 'allocation',
    amount: view.amount ?? 0,
    at: view.at ?? '',
    by: view.by ?? '',
    receipt: toAppReceiptRef(view.receipt),
    obligation: toAppObligationRef(view.obligation),
    salesReturn: toAppSalesReturnRef(view.salesReturn),
  };
}

function toAppEntry(view: Partial<AccountEntryView>): AppAccountEntry {
  return {
    action: view.action ?? 'allocate',
    by: view.by ?? '',
    at: view.at ?? '',
    reason: view.reason ?? null,
    amount: view.amount ?? null,
    receipt: toAppReceiptRef(view.receipt),
    obligation: toAppObligationRef(view.obligation),
    salesReturn: toAppSalesReturnRef(view.salesReturn),
    proforma: toAppProformaRef(view.proforma),
  };
}

function toAppStatementRow(view: StatementRowView): AppStatementRow {
  return {
    ...toAppAccountObligation(view),
    kind: view.kind,
    state: view.state,
    counted: view.counted,
  };
}

function toAppStatementTotals(view: Partial<StatementTotalsView> = {}): AppStatementTotals {
  return {
    amount: view.amount ?? 0,
    settled: view.settled ?? 0,
    released: view.released ?? 0,
    stillOwed: view.stillOwed ?? 0,
    overdue: view.overdue ?? 0,
  };
}

function toAppStatement(view: Partial<CustomerStatementView> = {}): AppCustomerStatement {
  return {
    rows: (view.rows ?? []).map((row) => toAppStatementRow(row)),
    firm: toAppStatementTotals(view.firm),
    forecast: toAppStatementTotals(view.forecast),
    invoicesWithoutTerms: {
      count: view.invoicesWithoutTerms?.count ?? 0,
      amount: view.invoicesWithoutTerms?.amount ?? 0,
    },
  };
}

function toAppAccount(view: Partial<CustomerAccountView>): AppCustomerAccount {
  return {
    ...toAppSummary(view),
    version: view.version ?? 0,
    openingCredit: view.openingCredit ?? 0,
    receipts: (view.receipts ?? []).map((receipt) => toAppReceipt(receipt)),
    obligations: (view.obligations ?? []).map((obligation) => toAppAccountObligation(obligation)),
    statement: toAppStatement(view.statement),
    settlements: (view.settlements ?? []).map((settlement) => toAppSettlement(settlement)),
    returns: (view.returns ?? []).map((part) => toAppReturnPart(part)),
    history: (view.history ?? []).map((entry) => toAppEntry(entry)),
  };
}

/**
 * `/api/finance/customer-account(s)/**` (finance area 4) — the System Admin's and the two sales
 * roles' (opening credit and obligations the System Admin's alone); 403 for anyone else, 404 while
 * finance is off, 503 `sales-data-unavailable` when Nosa cannot be read. A write answers 204 and the caller reads
 * the account again; every write names the account by its detail code and the `version` the page
 * read, so a write someone else made meanwhile is refused (409 `customer-account-changed`) rather
 * than overtaken. Refusals are `features/finance/server-errors.ts`'.
 */
@Injectable({ providedIn: 'root' })
export class CustomerAccountsGateway {
  private readonly api = inject(FinanceService);

  /** By detail code, as the API orders them. */
  list(): Observable<AppCustomerAccountSummary[]> {
    return this.api
      .customerAccountControllerList()
      .pipe(map((view) => (view?.items ?? []).map((item) => toAppSummary(item))));
  }

  /** 404 `customer-account-not-found` when the code names no customer the list holds. */
  get(detailCode: string): Observable<AppCustomerAccount> {
    return this.api
      .customerAccountControllerDetail({ detailCode })
      .pipe(map((view) => toAppAccount(view)));
  }

  allocate(
    account: AppAccountSeen,
    receiptReference: string,
    rows: readonly AppSettlementRow[],
  ): Observable<void> {
    return this.api.customerAccountControllerAllocate({
      ...account,
      receiptReference,
      rows: rows.map((row) => ({ ...row })),
    });
  }

  moveToCredit(
    account: AppAccountSeen,
    receiptReference: string,
    amount: number,
  ): Observable<void> {
    return this.api.customerAccountControllerMoveToCredit({ ...account, receiptReference, amount });
  }

  spendCredit(account: AppAccountSeen, rows: readonly AppSettlementRow[]): Observable<void> {
    return this.api.customerAccountControllerSpendCredit({
      ...account,
      rows: rows.map((row) => ({ ...row })),
    });
  }

  /** An active settlement undone, by the route its kind has. */
  undo(
    account: AppAccountSeen,
    settlement: Pick<AppUndoableSettlement, 'kind' | 'id'>,
    reason: string,
  ): Observable<void> {
    switch (settlement.kind) {
      case 'allocation':
        return this.api.customerAccountControllerUndoAllocation({
          ...account,
          allocationId: settlement.id,
          reason,
        });
      case 'credit-move':
        return this.api.customerAccountControllerUndoCreditMove({
          ...account,
          creditMoveId: settlement.id,
          reason,
        });
      case 'credit-spend':
        return this.api.customerAccountControllerUndoCreditSpend({
          ...account,
          creditSpendId: settlement.id,
          reason,
        });
    }
  }

  /** A bounced cheque's every active allocation and move to credit undone, in one write (area 5). */
  returnChequeToUnpaid(
    account: AppAccountSeen,
    receiptReference: string,
    reason: string,
  ): Observable<void> {
    return this.api.customerAccountControllerReturnCheque({ ...account, receiptReference, reason });
  }

  /** A bounced cheque left as it is, awaiting collection: nothing is undone (area 5). */
  awaitCheque(account: AppAccountSeen, receiptReference: string, reason: string): Observable<void> {
    return this.api.customerAccountControllerAwaitCheque({ ...account, receiptReference, reason });
  }

  /** A return's reductions, credit and forecast, made in one write (area 7). */
  decideReturn(account: AppAccountSeen, decision: AppReturnDecisionInput): Observable<void> {
    const { forecast, rows, ...rest } = decision;
    return this.api.customerAccountControllerDecideReturn({
      ...account,
      ...rest,
      rows: rows.map((row) => ({ ...row })),
      ...(forecast === undefined ? {} : { forecast: { ...forecast } }),
    });
  }

  /** All of a decision undone at once; one that made a forecast carries the pro-forma's version. */
  undoReturnDecision(
    account: AppAccountSeen,
    decision: Pick<AppReturnDecision, 'id' | 'forecast' | 'proformaVersion'>,
    reason: string,
  ): Observable<void> {
    const { id, forecast, proformaVersion } = decision;
    return this.api.customerAccountControllerUndoReturnDecision({
      ...account,
      decisionId: id,
      ...(forecast === null || proformaVersion === null
        ? {}
        : { expectedProformaVersion: proformaVersion }),
      reason,
    });
  }

  /** The System Admin's: a whole Rial amount ≥ 0. */
  setOpeningCredit(account: AppAccountSeen, amount: number, reason: string): Observable<void> {
    return this.api.customerAccountControllerSetOpeningCredit({ ...account, amount, reason });
  }

  /** The System Admin's: each row becomes a firm obligation of its own. */
  recordOpeningObligations(
    account: AppAccountSeen,
    rows: readonly AppOpeningObligationInput[],
    reason: string,
  ): Observable<void> {
    return this.api.customerAccountControllerRecordOpeningObligations({
      ...account,
      rows: rows.map((row) => ({ ...row })),
      reason,
    });
  }

  /** The System Admin's, while nothing settles it: kept in the history, out of every total. */
  undoOpeningObligation(
    account: AppAccountSeen,
    openingObligationId: string,
    reason: string,
  ): Observable<void> {
    return this.api.customerAccountControllerUndoOpeningObligation({
      ...account,
      openingObligationId,
      reason,
    });
  }
}
