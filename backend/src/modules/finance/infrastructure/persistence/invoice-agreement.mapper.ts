import { InvoiceAgreementRow } from '@finance/application/service/invoice-agreement.reader';
import {
  INVOICE_ACTIONS,
  InvoiceAgreement,
  InvoiceEntry,
} from '@finance/domain/invoice-agreement.aggregate';
import {
  InvoiceTerm,
  InvoiceTermDue,
  InvoiceTerms,
} from '@finance/domain/value/invoice-terms';
import {
  Obligation,
  OBLIGATION_OUT_REASONS,
  OBLIGATION_STATES,
} from '@finance/domain/value/obligation';
import { Prisma } from '@prisma/client';

import {
  amountOf,
  fromDateColumn,
  methodsOf,
  obligationState,
  oneOf,
  storedAmount,
  toDateColumn,
} from './proforma-status.mapper';

/** What a list reads of an agreement: its terms and obligations in their order. */
export const INVOICE_AGREEMENT_ROW_INCLUDE = {
  terms: { orderBy: { position: 'asc' } },
  obligations: { orderBy: { position: 'asc' } },
} satisfies Prisma.InvoiceAgreementRecordInclude;

/** What a record is loaded with: the same and its history. */
export const INVOICE_AGREEMENT_INCLUDE = {
  ...INVOICE_AGREEMENT_ROW_INCLUDE,
  entries: { orderBy: { position: 'asc' } },
} satisfies Prisma.InvoiceAgreementRecordInclude;

type AgreementRow = Prisma.InvoiceAgreementRecordGetPayload<{
  include: typeof INVOICE_AGREEMENT_ROW_INCLUDE;
}>;
type AgreementRecordRow = Prisma.InvoiceAgreementRecordGetPayload<{
  include: typeof INVOICE_AGREEMENT_INCLUDE;
}>;
type TermRow = Prisma.InvoiceTermRecordGetPayload<object>;
type ObligationRow = Prisma.InvoiceObligationGetPayload<object>;
type EntryRow = Prisma.InvoiceAgreementEntryGetPayload<object>;

export function toAgreement(row: AgreementRecordRow): InvoiceAgreement {
  return InvoiceAgreement.fromPersistence({
    reference: row.reference,
    terms: termsOf(row.terms),
    obligations: row.obligations.map((each) => toObligation(each)),
    history: row.entries.map((each) => toEntry(each)),
  });
}

export function toAgreementRow(row: AgreementRow): InvoiceAgreementRow {
  return {
    reference: row.reference,
    version: row.version,
    terms: termsOf(row.terms),
    obligations: row.obligations.map((each) => toObligation(each)),
  };
}

function termsOf(rows: readonly TermRow[]): InvoiceTerms | null {
  return rows.length === 0
    ? null
    : InvoiceTerms.of(
        rows.map((row) => ({
          amount: amountOf(row),
          methods: methodsOf(row.methods),
          due: dueOf(row),
        })),
      );
}

function dueOf(row: TermRow): InvoiceTermDue {
  if (row.dueBasis === 'date') {
    const date = fromDateColumn(row.dueDate);
    if (date === null) {
      throw new Error(`A date term without a date: ${row.reference}`);
    }
    return { basis: 'date', date };
  }
  if (row.dueBasis !== 'after-invoice') {
    throw new Error(`Not an invoice term's due basis: ${row.dueBasis}`);
  }
  if (row.dueDays === null) {
    throw new Error(`An after-invoice term without days: ${row.reference}`);
  }
  return { basis: 'after-invoice', days: row.dueDays };
}

function toObligation(row: ObligationRow): Obligation {
  return Obligation.fromPersistence({
    id: row.id,
    termPosition: row.termPosition,
    termTitle: row.termTitle,
    kind: 'firm',
    amount: row.amount,
    dueDate: fromDateColumn(row.dueDate)!,
    methods: methodsOf(row.methods),
    state: oneOf(OBLIGATION_STATES, row.state, 'an obligation state'),
    outReason:
      row.outReason === null
        ? null
        : oneOf(
            OBLIGATION_OUT_REASONS,
            row.outReason,
            'an obligation out reason',
          ),
    outAt: row.outAt,
    outVersion: row.outVersion,
  });
}

function toEntry(row: EntryRow): InvoiceEntry {
  return {
    action: oneOf(INVOICE_ACTIONS, row.action, 'an invoice action'),
    by: { userId: row.byUserId, name: row.byName },
    at: row.occurredAt,
    reason: row.reason,
  };
}

export function invoiceTermRow(
  reference: string,
  term: InvoiceTerm,
  position: number,
): Prisma.InvoiceTermRecordCreateManyInput {
  const { amount, due } = term;
  return {
    reference,
    position,
    amountKind: amount.kind,
    amount: storedAmount(amount),
    methods: [...term.methods],
    dueBasis: due.basis,
    dueDate: due.basis === 'date' ? toDateColumn(due.date) : null,
    dueDays: due.basis === 'date' ? null : due.days,
  };
}

export function invoiceObligationRow(
  reference: string,
  obligation: Obligation,
  position: number,
): Prisma.InvoiceObligationCreateManyInput {
  return {
    id: obligation.id.asString(),
    reference,
    position,
    termPosition: obligation.termPosition,
    termTitle: obligation.termTitle,
    amount: obligation.amount,
    dueDate: toDateColumn(obligation.dueDate)!,
    methods: [...obligation.methods],
    ...obligationState(obligation),
  };
}

export function invoiceEntryRow(
  reference: string,
  entry: InvoiceEntry,
  position: number,
): Prisma.InvoiceAgreementEntryCreateManyInput {
  return {
    reference,
    position,
    action: entry.action,
    byUserId: entry.by.userId,
    byName: entry.by.name,
    occurredAt: entry.at,
    reason: entry.reason,
  };
}
