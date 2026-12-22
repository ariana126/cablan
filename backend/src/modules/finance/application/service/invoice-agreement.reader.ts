import { InvoiceTerms } from '@finance/domain/value/invoice-terms';
import { Obligation } from '@finance/domain/value/obligation';

/** An invoice's agreement as the lists read it (area 3b): everything but its history. */
export interface InvoiceAgreementRow {
  /** The sales data's key of the invoice. */
  readonly reference: string;
  readonly version: number;
  /** `null` when none are in force. */
  readonly terms: InvoiceTerms | null;
  /** In the order they were made, active and out alike. */
  readonly obligations: readonly Obligation[];
}

/** The read side of the invoices' agreements: several in one read, never one per invoice. */
export abstract class InvoiceAgreementReader {
  /** Every agreement with terms in force, whatever the sales data says of its invoice now. */
  abstract withTerms(): Promise<InvoiceAgreementRow[]>;
  /** The agreements of these invoices that have a record, terms in force or not; `[]` for none asked. */
  abstract of(references: readonly string[]): Promise<InvoiceAgreementRow[]>;
}
