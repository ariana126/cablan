import { Activity } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { GetRequest, LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { behindTheScenesAsTheSystemAdmin } from '../common/observer';

/**
 * The HTTP side of the receipt triage («دریافت پرداخت»), below whoever needs it: the seeding in
 * `sales-documents.ts`, `receipts-and-credit.ts` for a receipt sales doesn't see, and
 * `receipt-triage.ts`.
 *
 * A row's `version` is its customer's account's: one decision makes it old on every row of that
 * customer.
 */

export type ReceiptDecision = 'to-sales' | 'set-aside';

export interface TriageRow {
  /** Opaque: what a decision names the receipt by. */
  receipt: string;
  voucherNumber: string;
  detailCode: string;
  chequeNumber: string | null;
  state: 'pending' | ReceiptDecision;
  reason: string | null;
  version: number;
}

export interface TriageList {
  rows: TriageRow[];
}

export const TRIAGE = 'finance/receipt-triage';

/** How the Gherkin names a receipt: `receipts-and-credit.ts#receiptNamed`. */
interface NamedReceipt {
  readonly kind: 'line' | 'cheque';
  readonly id: string;
  readonly label: string;
}

/** The one row of a list this receipt is. */
export const theRowOf = (
  { kind, id, label }: NamedReceipt,
  { rows }: TriageList,
): TriageRow => {
  const matching = rows.filter((row) =>
    kind === 'cheque'
      ? row.chequeNumber === id
      : row.chequeNumber === null && row.voucherNumber === id,
  );
  if (matching.length !== 1) {
    throw new Error(
      `The receipt triage lists ${matching.length} receipts «${label}», not one.`,
    );
  }
  return matching[0];
};

/** The receipt as the triage has it now, read behind the scenes. */
export const theReceiptInTriage = (receipt: NamedReceipt): Promise<TriageRow> =>
  behindTheScenesAsTheSystemAdmin(async (admin) => {
    await admin.attemptsTo(
      Send.a(GetRequest.to(`${TRIAGE}?state=all`)),
      Ensure.that(LastResponse.status(), equals(200)),
    );
    return theRowOf(
      receipt,
      await admin.answer(LastResponse.body<TriageList>()),
    );
  });

export const SendTheDecision = (
  decision: ReceiptDecision,
  {
    detailCode,
    receipt,
    version,
  }: Pick<TriageRow, 'detailCode' | 'receipt' | 'version'>,
  reason?: string,
): Activity =>
  Send.a(
    PostRequest.to(`${TRIAGE}/${decision}`).with({
      detailCode,
      receipt,
      version,
      ...(reason === undefined ? {} : { reason }),
    }),
  );
