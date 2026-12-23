import { ReturnDecisionView } from '@finance/domain/value/return-decision';

/** A return decision in force, as the lists and pages read it (area 7): what its flags are computed from. */
export type ReturnDecisionRow = ReturnDecisionView;

/**
 * The return decisions of every customer account in one read (area 7) —
 * never one per customer, pro-forma or invoice.
 */
export abstract class ReturnDecisionReader {
  /** Every account's decisions not undone. */
  abstract inForce(): Promise<ReturnDecisionRow[]>;
  /** The decisions with these ids, undone or not — what a history names; `[]` for none asked. */
  abstract byIds(ids: readonly string[]): Promise<ReturnDecisionRow[]>;
  /**
   * Of these invoices, those with a decision in force on the part
   * `proformaReference` stands behind, or on their own part for `null` — a
   * decision on one part never holds another. A write that would undo a
   * conversion or change an invoice's terms reads it inside its
   * transaction, holding the customer's or the invoice's lock.
   */
  abstract invoicesDecided(
    proformaReference: string | null,
    references: readonly string[],
  ): Promise<ReadonlySet<string>>;
}
