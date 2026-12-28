import { InvoiceAgreementRow } from '@finance/application/service/invoice-agreement.reader';
import { ProformaObligationRow } from '@finance/application/service/proforma-obligation.reader';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ObligationSource } from '@finance/domain/value/account-amounts';
import {
  OPENING_OBLIGATION_TITLE,
  openingSource,
} from '@finance/domain/value/opening-obligation';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

/** An obligation as the customer accounts read it, whichever it belongs to: a pro-forma, (area 3b) an invoice with terms of its own, or the account itself, for a debt from before finance's start. */
export interface AccountObligationRow extends Omit<
  ProformaObligationRow,
  'proformaReference' | 'invoiceReference'
> {
  readonly source: ObligationSource;
  /** The invoice whose conversion on the pro-forma made it; `null` for any other. */
  readonly convertedInvoice: string | null;
}

/** The pro-formas' obligations, then the invoices' own, then the active opening obligations of `accounts`. */
export function accountObligations(
  proformas: readonly ProformaObligationRow[],
  invoices: readonly InvoiceAgreementRow[],
  accounts: readonly CustomerAccount[],
): AccountObligationRow[] {
  return [
    ...proformas.map(({ proformaReference, invoiceReference, ...row }) => ({
      ...row,
      source: { document: 'proforma' as const, reference: proformaReference },
      convertedInvoice: invoiceReference,
    })),
    ...invoices.flatMap(({ reference, obligations }) =>
      obligations.map((obligation) => ({
        source: { document: 'invoice' as const, reference },
        obligationId: obligation.id.asString(),
        termTitle: obligation.termTitle,
        kind: obligation.kind,
        active: obligation.isActive(),
        amount: obligation.amount,
        dueDate: obligation.dueDate,
        methods: obligation.methods,
        convertedInvoice: null,
        position: obligation.termPosition,
      })),
    ),
    ...accounts.flatMap((account) =>
      account.activeOpeningObligations().map((opening, position) => ({
        source: openingSource(account.detailCode()),
        obligationId: opening.id,
        termTitle: OPENING_OBLIGATION_TITLE,
        kind: 'firm' as const,
        active: true,
        amount: opening.amount,
        dueDate: opening.dueDate,
        methods: [],
        convertedInvoice: null,
        position,
      })),
    ),
  ];
}

/** The documents an account's obligations belong to, as the sales data holds them now from the start date on. */
export class AccountDocuments {
  private readonly held: ReadonlyMap<string, ProformaSummary | UnlinkedInvoice>;

  constructor(
    proformas: readonly ProformaSummary[],
    invoices: readonly UnlinkedInvoice[],
  ) {
    this.held = new Map<string, ProformaSummary | UnlinkedInvoice>([
      ...proformas.map(
        (proforma) =>
          [
            keyOf({ document: 'proforma', reference: proforma.reference }),
            proforma,
          ] as const,
      ),
      ...invoices.map(
        (invoice) =>
          [
            keyOf({ document: 'invoice', reference: invoice.reference }),
            invoice,
          ] as const,
      ),
    ]);
  }

  /**
   * The document's customer now; `null` with no detail code, or when the sales
   * data does not hold it. An opening obligation is always its account's.
   */
  customerOf(source: ObligationSource): string | null {
    if (source.document === 'opening') return source.reference;
    return this.held.get(keyOf(source))?.customer?.detailCode ?? null;
  }

  /** The document's number now; `null` when the sales data does not hold it. */
  numberOf(source: ObligationSource): string | null {
    return this.held.get(keyOf(source))?.number ?? null;
  }
}

function keyOf(source: ObligationSource): string {
  return `${source.document}\u0000${source.reference}`;
}
