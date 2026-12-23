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
  ReturnDecisionView,
  StoredReturnDecision,
} from '@finance/domain/value/return-decision';
import {
  SetAsideAct,
  SetAsideView,
  StoredSetAside,
} from '@finance/domain/value/set-aside';
import { Prisma } from '@prisma/client';

import { fromDateColumn, oneOf, toDateColumn } from './proforma-status.mapper';

/** What a customer account is read with: its children in the order they were made. */
export const CUSTOMER_ACCOUNT_INCLUDE = {
  settlements: { orderBy: { position: 'asc' } },
  setAsides: { orderBy: { position: 'asc' } },
  chequeWaits: { orderBy: { position: 'asc' } },
  returnDecisions: { orderBy: { position: 'asc' } },
  entries: { orderBy: { position: 'asc' } },
} satisfies Prisma.CustomerAccountRecordInclude;

/** The same without the history — the customer list's totals need none (`fromPersistence` reads the version off the row). */
export const CUSTOMER_ACCOUNT_TOTALS_INCLUDE = {
  settlements: { orderBy: { position: 'asc' } },
  setAsides: { orderBy: { position: 'asc' } },
  chequeWaits: { orderBy: { position: 'asc' } },
  returnDecisions: { orderBy: { position: 'asc' } },
} satisfies Prisma.CustomerAccountRecordInclude;

type AccountRow = Prisma.CustomerAccountRecordGetPayload<{
  include: typeof CUSTOMER_ACCOUNT_TOTALS_INCLUDE;
}> & { entries?: Prisma.CustomerAccountEntryGetPayload<object>[] };
type SettlementRow = Prisma.CustomerAccountSettlementGetPayload<object>;
type SetAsideRow = Prisma.CustomerAccountSetAsideGetPayload<object>;
type ChequeWaitRow = Prisma.CustomerAccountChequeWaitGetPayload<object>;
type ReturnDecisionRow = Prisma.CustomerAccountReturnDecisionGetPayload<object>;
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
    setAsides: row.setAsides.map((setAside) => toStoredSetAside(setAside)),
    chequeWaits: row.chequeWaits.map((wait) => toStoredChequeWait(wait)),
    returnDecisions: row.returnDecisions.map((decision) =>
      toStoredReturnDecision(decision),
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

/** The undo of a settlement or a return decision; its columns are set together. */
function toUndo(row: SettlementRow | ReturnDecisionRow): SettlementUndo | null {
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

function toStoredSetAside(row: SetAsideRow): StoredSetAside {
  return {
    id: row.id,
    receiptReference: row.receiptReference,
    setAside: {
      by: { userId: row.byUserId, name: row.byName },
      at: row.setAsideAt,
      reason: row.reason,
      version: row.version,
    },
    broughtBack:
      row.broughtBackAt === null
        ? null
        : {
            by: {
              userId: row.broughtBackByUserId!,
              name: row.broughtBackByName!,
            },
            at: row.broughtBackAt,
            reason: row.broughtBackReason!,
            version: row.broughtBackVersion!,
          },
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

/** The obligation a row names: a pro-forma's, or (area 3b) an invoice's own. */
export function obligationOf(
  row: ObligationColumns,
): SettledObligationRef | null {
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
}

/** One pair at most is set, by the obligation's document. */
function obligationColumns(
  obligation: SettledObligationRef | null,
): ObligationColumns {
  const invoices = obligation?.source.document === 'invoice';
  const reference = obligation?.source.reference ?? null;
  const obligationId = obligation?.obligationId ?? null;
  return {
    proformaReference: invoices ? null : reference,
    obligationId: invoices ? null : obligationId,
    invoiceReference: invoices ? reference : null,
    invoiceObligationId: invoices ? obligationId : null,
  };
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

/** The undo columns of a settlement or a return decision, set together (all `null` while it stands). */
export function undoColumns(undo: SettlementUndo | null) {
  return {
    undoneByUserId: undo?.by.userId ?? null,
    undoneByName: undo?.by.name ?? null,
    undoneAt: undo?.at ?? null,
    undoReason: undo?.reason ?? null,
    undoneVersion: undo?.version ?? null,
  };
}

export function setAsideRow(
  detailCode: string,
  setAside: SetAsideView,
  position: number,
): Prisma.CustomerAccountSetAsideCreateManyInput {
  return {
    id: setAside.id,
    detailCode,
    position,
    receiptReference: setAside.receiptReference,
    byUserId: setAside.setAside.by.userId,
    byName: setAside.setAside.by.name,
    setAsideAt: setAside.setAside.at,
    reason: setAside.setAside.reason,
    version: setAside.setAside.version,
    ...broughtBackColumns(setAside.broughtBack),
  };
}

/** A set-aside's bring-back columns, set together (all `null` while in force). */
export function broughtBackColumns(act: SetAsideAct | null) {
  return {
    broughtBackByUserId: act?.by.userId ?? null,
    broughtBackByName: act?.by.name ?? null,
    broughtBackAt: act?.at ?? null,
    broughtBackReason: act?.reason ?? null,
    broughtBackVersion: act?.version ?? null,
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
