import { DomainException } from '@framework/domain';

import { obligationTitle } from '../value/obligation';

/** A settled obligation as the refusal names it: its term's title and, for an invoice's, the invoice's reference. */
export interface SettledObligationName {
  readonly termTitle: string;
  readonly invoiceReference: string | null;
}

/**
 * A write would take out obligations that have an active settlement
 * (area 4, design §5.7): an obligation with one never goes out. 409
 * `obligation-settled`, naming them (`titles`, the contract's `obligations`
 * extension) — an invoice's titled with its number once `namedWith` the
 * numbers the sales data gives now; the term's title alone until then, or
 * when the sales data no longer links the invoice.
 */
export class ObligationSettled extends DomainException {
  public readonly titles: readonly string[];

  constructor(
    public readonly reference: string,
    public readonly obligations: readonly SettledObligationName[],
    invoiceNumbers: ReadonlyMap<string, string> = new Map(),
  ) {
    super(
      `Pro-forma ${reference} has settled obligations: ${obligations.map((each) => each.termTitle).join(', ')}`,
    );
    this.titles = obligations.map((each) =>
      obligationTitle(
        each.termTitle,
        each.invoiceReference === null
          ? null
          : (invoiceNumbers.get(each.invoiceReference) ?? null),
      ),
    );
  }

  /** The same refusal, each invoice's obligation titled with its number from `invoiceNumbers` (by reference). */
  namedWith(invoiceNumbers: ReadonlyMap<string, string>): ObligationSettled {
    return new ObligationSettled(
      this.reference,
      this.obligations,
      invoiceNumbers,
    );
  }
}
