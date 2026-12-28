import { CustomerAccountState } from '@finance/domain/customer-account.aggregate';
import { SettledObligationRef } from '@finance/domain/value/account-amounts';
import {
  ACCOUNT_ACTIONS,
  AccountEntry,
} from '@finance/domain/value/account-entry';
import {
  ACCOUNT_SETTLEMENT_KINDS,
  AccountSettlementView,
  SettlementUndo,
  StoredAccountSettlement,
} from '@finance/domain/value/account-settlement';
import { StoredChequeWait } from '@finance/domain/value/cheque-wait';
import {
  OpeningObligationView,
  openingSource,
  StoredOpeningObligation,
} from '@finance/domain/value/opening-obligation';
import {
  ReturnDecisionView,
  StoredReturnDecision,
} from '@finance/domain/value/return-decision';
import {
  StoredTriageDecision,
  TRIAGE_DECISION_KINDS,
  TriageDecisionView,
} from '@finance/domain/value/triage-decision';
import { Prisma } from '@prisma/client';

import { fromDateColumn, oneOf, toDateColumn } from './proforma-status.mapper';

/** What a customer account is read with: its children in the order they were made. */
export const CUSTOMER_ACCOUNT_INCLUDE = {
  settlements: { orderBy: { position: 'asc' } },
  receiptDecisions: { orderBy: { position: 'asc' } },
  chequeWaits: { orderBy: { position: 'asc' } },
  returnDecisions: { orderBy: { position: 'asc' } },
  openingObligations: { orderBy: { position: 'asc' } },
  entries: { orderBy: { position: 'asc' } },
} satisfies Prisma.CustomerAccountRecordInclude;

/** The same without the history — the customer list's totals need none (`fromPersistence` reads the version off the row). */
export const CUSTOMER_ACCOUNT_TOTALS_INCLUDE = {
  settlements: { orderBy: { position: 'asc' } },
  receiptDecisions: { orderBy: { position: 'asc' } },
  chequeWaits: { orderBy: { position: 'asc' } },
  returnDecisions: { orderBy: { position: 'asc' } },
  openingObligations: { orderBy: { position: 'asc' } },
} satisfies Prisma.CustomerAccountRecordInclude;

type AccountRow = Prisma.CustomerAccountRecordGetPayload<{
  include: typeof CUSTOMER_ACCOUNT_TOTALS_INCLUDE;
}> & { entries?: Prisma.CustomerAccountEntryGetPayload<object>[] };
type SettlementRow = Prisma.CustomerAccountSettlementGetPayload<object>;
type ReceiptDecisionRow =
  Prisma.CustomerAccountReceiptDecisionGetPayload<object>;
type ChequeWaitRow = Prisma.CustomerAccountChequeWaitGetPayload<object>;
type ReturnDecisionRow = Prisma.CustomerAccountReturnDecisionGetPayload<object>;
type OpeningObligationRow =
  Prisma.CustomerAccountOpeningObligationGetPayload<object>;
type EntryRow = Prisma.CustomerAccountEntryGetPayload<object>;

/** A stored account; its history `[]` when it was read without it. */
export function toAccountState(row: AccountRow): CustomerAccountState {
  return {
    detailCode: row.detailCode,
    openingCredit: row.openingCredit,
    version: row.version,
    settlements: row.settlements.map((settlement) =>
      toStoredSettlement(settlement),
    ),
    triageDecisions: row.receiptDecisions.map((decision) =>
      toStoredTriageDecision(decision),
    ),
    chequeWaits: row.chequeWaits.map((wait) => toStoredChequeWait(wait)),
    returnDecisions: row.returnDecisions.map((decision) =>
      toStoredReturnDecision(decision),
    ),
    openingObligations: row.openingObligations.map((opening) =>
      toStoredOpeningObligation(opening),
    ),
    entries: (row.entries ?? []).map((entry) => toEntry(entry)),
  };
}

function toStoredSettlement(row: SettlementRow): StoredAccountSettlement {
  return {
    id: row.id,
    kind: oneOf(ACCOUNT_SETTLEMENT_KINDS, row.kind, 'a settlement kind'),
    receiptReference: row.receiptReference,
    obligation: obligationOf(row),
    amount: row.amount,
    by: { userId: row.byUserId, name: row.byName },
    at: row.madeAt,
    version: row.version,
    returnDecisionId: row.returnDecisionId,
    undo: toUndo(row),
  };
}

function toStoredOpeningObligation(
  row: OpeningObligationRow,
): StoredOpeningObligation {
  return {
    id: row.id,
    amount: row.amount,
    // Never null: the column is not.
    dueDate: fromDateColumn(row.dueDate)!,
    recorded: {
      by: { userId: row.byUserId, name: row.byName },
      at: row.recordedAt,
      reason: row.reason,
      version: row.version,
    },
    undo: toUndo(row),
  };
}

export function openingObligationRow(
  detailCode: string,
  opening: OpeningObligationView,
  position: number,
): Prisma.CustomerAccountOpeningObligationCreateManyInput {
  return {
    id: opening.id,
    detailCode,
    position,
    amount: opening.amount,
    dueDate: toDateColumn(opening.dueDate)!,
    byUserId: opening.recorded.by.userId,
    byName: opening.recorded.by.name,
    recordedAt: opening.recorded.at,
    reason: opening.recorded.reason,
    version: opening.recorded.version,
    ...undoColumns(opening.undo),
  };
}

/** The undo of a settlement, a return decision or an opening obligation; its columns are set together. */
function toUndo(
  row: SettlementRow | ReturnDecisionRow | OpeningObligationRow,
): SettlementUndo | null {
  return row.undoneAt === null
    ? null
    : {
        by: { userId: row.undoneByUserId!, name: row.undoneByName! },
        at: row.undoneAt,
        reason: row.undoReason!,
        version: row.undoneVersion!,
      };
}

export function toStoredReturnDecision(
  row: ReturnDecisionRow,
): StoredReturnDecision {
  return {
    id: row.id,
    partReference: row.partReference,
    invoiceReference: row.invoiceReference,
    proformaReference: row.proformaReference,
    amount: row.amount,
    reduction: row.reduction,
    credit: row.credit,
    forecast:
      row.forecastAmount === null
        ? null
        : {
            amount: row.forecastAmount,
            // Never null here: a CHECK sets the two together.
            date: fromDateColumn(row.forecastDate)!,
          },
    by: { userId: row.byUserId, name: row.byName },
    at: row.decidedAt,
    version: row.version,
    undo: toUndo(row),
  };
}

function toStoredTriageDecision(row: ReceiptDecisionRow): StoredTriageDecision {
  return {
    id: row.id,
    receiptReference: row.receiptReference,
    kind: oneOf(TRIAGE_DECISION_KINDS, row.kind, 'a triage decision'),
    by: { userId: row.byUserId, name: row.byName },
    at: row.madeAt,
    reason: row.reason,
    version: row.version,
  };
}

function toStoredChequeWait(row: ChequeWaitRow): StoredChequeWait {
  return {
    id: row.id,
    receiptReference: row.receiptReference,
    bounceReference: row.bounceReference,
    act: {
      by: { userId: row.byUserId, name: row.byName },
      at: row.awaitedAt,
      reason: row.reason,
      version: row.version,
    },
  };
}

function toEntry(row: EntryRow): AccountEntry {
  const obligation = obligationOf(row);
  return {
    action: oneOf(ACCOUNT_ACTIONS, row.action, 'an account action'),
    by: { userId: row.byUserId, name: row.byName },
    at: row.occurredAt,
    version: row.version,
    reason: row.reason,
    amount: row.amount,
    receiptReference: row.receiptReference,
    obligation,
    settlementId: row.settlementId,
    ...(row.returnDecisionId === null
      ? {}
      : { returnDecisionId: row.returnDecisionId }),
    // A pro-forma with no obligation: the one a void or close freed.
    ...(obligation === null && row.proformaReference !== null
      ? { proformaReference: row.proformaReference }
      : {}),
  };
}

/** The obligation a row names: a pro-forma's, (area 3b) an invoice's own, or one of the account's opening obligations. */
export function obligationOf(
  row: ObligationColumns & { readonly detailCode: string },
): SettledObligationRef | null {
  if (row.openingObligationId !== null) {
    return {
      source: openingSource(row.detailCode),
      obligationId: row.openingObligationId,
    };
  }
  if (row.invoiceReference !== null && row.invoiceObligationId !== null) {
    return {
      source: { document: 'invoice', reference: row.invoiceReference },
      obligationId: row.invoiceObligationId,
    };
  }
  return row.proformaReference === null || row.obligationId === null
    ? null
    : {
        source: { document: 'proforma', reference: row.proformaReference },
        obligationId: row.obligationId,
      };
}

interface ObligationColumns {
  readonly proformaReference: string | null;
  readonly obligationId: string | null;
  readonly invoiceReference: string | null;
  readonly invoiceObligationId: string | null;
  readonly openingObligationId: string | null;
}

const NO_OBLIGATION: ObligationColumns = {
  proformaReference: null,
  obligationId: null,
  invoiceReference: null,
  invoiceObligationId: null,
  openingObligationId: null,
};

/** One document's columns at most are set, by the obligation's document. */
function obligationColumns(
  obligation: SettledObligationRef | null,
): ObligationColumns {
  if (obligation === null) return NO_OBLIGATION;
  const {
    source: { document, reference },
    obligationId,
  } = obligation;
  switch (document) {
    case 'proforma': {
      return { ...NO_OBLIGATION, proformaReference: reference, obligationId };
    }
    case 'invoice': {
      return {
        ...NO_OBLIGATION,
        invoiceReference: reference,
        invoiceObligationId: obligationId,
      };
    }
    // Its reference is the row's own detail code, so only the id is stored.
    case 'opening': {
      return { ...NO_OBLIGATION, openingObligationId: obligationId };
    }
  }
}

export function settlementRow(
  detailCode: string,
  settlement: AccountSettlementView,
  position: number,
): Prisma.CustomerAccountSettlementCreateManyInput {
  return {
    id: settlement.id,
    detailCode,
    position,
    kind: settlement.kind,
    receiptReference: settlement.receiptReference,
    ...obligationColumns(settlement.obligation),
    amount: settlement.amount,
    byUserId: settlement.by.userId,
    byName: settlement.by.name,
    madeAt: settlement.at,
    version: settlement.version,
    returnDecisionId: settlement.returnDecisionId,
    ...undoColumns(settlement.undo),
  };
}

export function returnDecisionRow(
  decision: ReturnDecisionView,
  position: number,
): Prisma.CustomerAccountReturnDecisionCreateManyInput {
  return {
    id: decision.id,
    detailCode: decision.detailCode,
    position,
    partReference: decision.partReference,
    invoiceReference: decision.invoiceReference,
    proformaReference: decision.proformaReference,
    amount: decision.amount,
    reduction: decision.reduction,
    credit: decision.credit,
    forecastAmount: decision.forecast?.amount ?? null,
    forecastDate: toDateColumn(decision.forecast?.date ?? null),
    byUserId: decision.by.userId,
    byName: decision.by.name,
    decidedAt: decision.at,
    version: decision.version,
    ...undoColumns(decision.undo),
  };
}

/** The undo columns of a settlement, a return decision or an opening obligation, set together (all `null` while it stands). */
export function undoColumns(undo: SettlementUndo | null) {
  return {
    undoneByUserId: undo?.by.userId ?? null,
    undoneByName: undo?.by.name ?? null,
    undoneAt: undo?.at ?? null,
    undoReason: undo?.reason ?? null,
    undoneVersion: undo?.version ?? null,
  };
}

export function receiptDecisionRow(
  detailCode: string,
  decision: TriageDecisionView,
  position: number,
): Prisma.CustomerAccountReceiptDecisionCreateManyInput {
  return {
    id: decision.id,
    detailCode,
    position,
    receiptReference: decision.receiptReference,
    kind: decision.kind,
    byUserId: decision.by.userId,
    byName: decision.by.name,
    madeAt: decision.at,
    reason: decision.reason,
    version: decision.version,
  };
}

export function chequeWaitRow(
  detailCode: string,
  wait: StoredChequeWait,
  position: number,
): Prisma.CustomerAccountChequeWaitCreateManyInput {
  return {
    id: wait.id,
    detailCode,
    position,
    receiptReference: wait.receiptReference,
    bounceReference: wait.bounceReference,
    byUserId: wait.act.by.userId,
    byName: wait.act.by.name,
    awaitedAt: wait.act.at,
    reason: wait.act.reason,
    version: wait.act.version,
  };
}

export function entryRow(
  detailCode: string,
  entry: AccountEntry,
  position: number,
): Prisma.CustomerAccountEntryCreateManyInput {
  const document = obligationColumns(entry.obligation);
  return {
    detailCode,
    position,
    action: entry.action,
    byUserId: entry.by.userId,
    byName: entry.by.name,
    occurredAt: entry.at,
    version: entry.version,
    reason: entry.reason,
    amount: entry.amount,
    receiptReference: entry.receiptReference,
    ...document,
    proformaReference:
      document.proformaReference ?? entry.proformaReference ?? null,
    settlementId: entry.settlementId,
    returnDecisionId: entry.returnDecisionId ?? null,
  };
}
