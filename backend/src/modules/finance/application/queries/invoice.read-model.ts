import { InvoiceEntry } from '@finance/domain/invoice-agreement.aggregate';
import { InvoiceFlag } from '@finance/domain/value/invoice-flags';
import { InvoiceTerms } from '@finance/domain/value/invoice-terms';
import { Obligation } from '@finance/domain/value/obligation';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

import { ObligationSettlementDetail } from './proforma.read-model';
import { ReturnPartReading } from './return-part.read-model';

/** Whether terms of the invoice's own are in force. */
export const INVOICE_STATUSES = ['without-terms', 'with-terms'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** An invoice without a pro-forma as the list shows it (area 3b). */
export interface InvoiceListItem {
  readonly reference: string;
  /** As the sales data holds it now; `null` when it is gone, or dated before the start date. */
  readonly invoice: UnlinkedInvoice | null;
  readonly status: InvoiceStatus;
  /** In Rial, of its active obligations; `null` without terms. */
  readonly stillOwed: bigint | null;
  /** Computed when read, never stored. */
  readonly flags: InvoiceFlag[];
}

/** One invoice's page: the list's item, its agreement, and what may be done with it. */
export interface InvoiceDetail extends InvoiceListItem {
  /** 0 with no record. */
  readonly version: number;
  /** `null` when none are in force. */
  readonly terms: InvoiceTerms | null;
  /** Active first, then those out; each in term order. */
  readonly obligations: readonly InvoiceObligation[];
  /** The customer's pro-formas this invoice may belong to (design §5.5), by number. */
  readonly openProformas: readonly OpenProforma[];
  /** In the sales data, with an unlinked part, nothing settled and no return decided. */
  readonly canSaveTerms: boolean;
  /** Terms in force, nothing settled and no return decided. */
  readonly canRemoveTerms: boolean;
  /** (Area 7) its sales returns, of its own part and of its pro-formas' alike. */
  readonly returns: readonly ReturnPartReading[];
  /** Newest first. */
  readonly history: readonly InvoiceEntry[];
}

/** One of an invoice's obligations, and what is settled of it. */
export interface InvoiceObligation {
  readonly obligation: Obligation;
  readonly settlement: ObligationSettlementDetail;
}

/** An approved or closed pro-forma not fully invoiced yet: `amount` is what is left of it, in Rial, above 0. */
export interface OpenProforma {
  readonly proformaReference: string;
  readonly proformaNumber: string;
  readonly amount: bigint;
}
