import { CustomerAccountState } from '@finance/domain/customer-account.aggregate';
import { SettledObligationRef } from '@finance/domain/value/account-amounts';
import {
  ACCOUNT_ACTIONS,
  AccountEntry,
} from '@finance/domain/value/account-entry';
import {
  ACCOUNT_SETTLEMENT_KINDS,
  AccountSettlementView,
  StoredAccountSettlement,
} from '@finance/domain/value/account-settlement';
import { StoredChequeWait } from '@finance/domain/value/cheque-wait';
import {
  SetAsideAct,
  SetAsideView,
  StoredSetAside,
} from '@finance/domain/value/set-aside';
import { Prisma } from '@prisma/client';

import { oneOf } from './proforma-status.mapper';

/** What a customer account is read with: its children in the order they were made. */
export const CUSTOMER_ACCOUNT_INCLUDE = {
  settlements: { orderBy: { position: 'asc' } },
  setAsides: { orderBy: { position: 'asc' } },
  chequeWaits: { orderBy: { position: 'asc' } },
  entries: { orderBy: { position: 'asc' } },
} satisfies Prisma.CustomerAccountRecordInclude;

/** The same without the history — the customer list's totals need none (`fromPersistence` reads the version off the row). */
export const CUSTOMER_ACCOUNT_TOTALS_INCLUDE = {
  settlements: { orderBy: { position: 'asc' } },
  setAsides: { orderBy: { position: 'asc' } },
  chequeWaits: { orderBy: { position: 'asc' } },
} satisfies Prisma.CustomerAccountRecordInclude;

type AccountRow = Prisma.CustomerAccountRecordGetPayload<{
  include: typeof CUSTOMER_ACCOUNT_TOTALS_INCLUDE;
}> & { entries?: Prisma.CustomerAccountEntryGetPayload<object>[] };
type SettlementRow = Prisma.CustomerAccountSettlementGetPayload<object>;
type SetAsideRow = Prisma.CustomerAccountSetAsideGetPayload<object>;
type ChequeWaitRow = Prisma.CustomerAccountChequeWaitGetPayload<object>;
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
    undo:
      row.undoneAt === null
        ? null
        : {
            by: { userId: row.undoneByUserId!, name: row.undoneByName! },
            at: row.undoneAt,
            reason: row.undoReason!,
            version: row.undoneVersion!,
          },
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
  return {
    action: oneOf(ACCOUNT_ACTIONS, row.action, 'an account action'),
    by: { userId: row.byUserId, name: row.byName },
    at: row.occurredAt,
    version: row.version,
    reason: row.reason,
    amount: row.amount,
    receiptReference: row.receiptReference,
    obligation: obligationOf(row),
    settlementId: row.settlementId,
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
    ...settlementUndo(settlement),
  };
}

/** A settlement's undo columns, set together (all `null` while active). */
export function settlementUndo(settlement: AccountSettlementView) {
  const { undo } = settlement;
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
    ...obligationColumns(entry.obligation),
    settlementId: entry.settlementId,
  };
}
