import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaLine } from '@finance/domain/value/proforma-line';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Receipt } from '@finance/domain/value/receipt';
import { ReturnPart } from '@finance/domain/value/return-part';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

/**
 * `SalesDocuments` for unit specs: answers whatever it was given, unfiltered —
 * a leaky source — or fails as unreachable.
 */
export class StubSalesDocuments implements SalesDocuments {
  private answer: ProformaSummary[] = [];
  private invoices: LinkedInvoice[] = [];
  private unlinked: UnlinkedInvoice[] = [];
  private held: UnlinkedInvoice[] | null = null;
  private receipts: Receipt[] = [];
  private returns: ReturnPart[] = [];
  private lines: ProformaLine[] = [];
  /** The start date each `proformaLines` asked from, in turn. */
  public readonly linesAskedFrom: string[] = [];
  /** How often every pro-forma was read (`proformasSince`). */
  public proformaReads = 0;
  public receiptReads = 0;
  /** How often returns were read, by any of the three reads (area 7). */
  public returnReads = 0;
  public invoiceReads = 0;
  public unlinkedReads = 0;
  /** How often one customer's were read (area 8). */
  public unlinkedReadsOfCustomer = 0;
  /** The references each `invoicesByReferences` asked for, in turn. */
  public readonly invoicesAsked: string[][] = [];
  private readonly aliases = new Map<string, string>();
  private unreachable = false;
  private lockHeld: () => boolean = () => false;
  private readonly meanwhile = new Map<
    'invoices' | 'receipts',
    () => Promise<void>
  >();

  answers(...proformas: ProformaSummary[]): void {
    this.answer = proformas;
  }

  /**
   * Also finds the pro-forma keyed `reference` when asked for `alias` — as
   * SQL Server finds `'123'` for `'123 '` (trailing spaces are ignored).
   */
  resolvesAlias(alias: string, reference: string): void {
    this.aliases.set(alias, reference);
  }

  /** The invoices it links, unfiltered by the start date. */
  links(...invoices: LinkedInvoice[]): void {
    this.invoices = invoices;
  }

  /** The invoices without a pro-forma, unfiltered by the start date. */
  leavesUnlinked(...invoices: UnlinkedInvoice[]): void {
    this.unlinked = invoices;
  }

  /**
   * The invoices it finds by reference, whatever their date or link — those
   * `leavesUnlinked` was given until told otherwise.
   */
  holdsInvoices(...invoices: UnlinkedInvoice[]): void {
    this.held = invoices;
  }

  /** The receipts it holds, unfiltered by the start date. */
  receives(...receipts: Receipt[]): void {
    this.receipts = receipts;
  }

  /** The return parts it holds (area 7), unfiltered by the start date. */
  holdsReturns(...returns: ReturnPart[]): void {
    this.returns = returns;
  }

  /** The lines it answers for any pro-forma it holds. */
  holdsLines(...lines: ProformaLine[]): void {
    this.lines = lines;
  }

  becomesUnreachable(): void {
    this.unreachable = true;
  }

  /**
   * Fails any read made while `held()` — a lock is held (area 4, design
   * §5.8: the sales data is read before the customer lock, never under it).
   */
  refusesReadsWhile(held: () => boolean): void {
    this.lockHeld = held;
  }

  /** While the next read of linked `invoices`, or of `receipts`, is under way, `commit` runs: another write commits. */
  commitsDuringRead(
    of: 'invoices' | 'receipts',
    commit: () => Promise<void>,
  ): void {
    this.meanwhile.set(of, commit);
  }

  private async whileReading(of: 'invoices' | 'receipts'): Promise<void> {
    const commit = this.meanwhile.get(of);
    this.meanwhile.delete(of);
    await commit?.();
  }

  private assertNotLocked(): void {
    if (this.lockHeld()) {
      throw new Error('The sales data was read while a lock was held');
    }
  }

  proformasSince(): Promise<ProformaSummary[]> {
    this.assertNotLocked();
    if (this.unreachable) {
      return Promise.reject(
        SalesDataUnavailable.because('the source is unreachable'),
      );
    }
    this.proformaReads += 1;
    return Promise.resolve([...this.answer]);
  }

  /**
   * The one given with this reference (or the one an alias resolves to),
   * unfiltered by the start date.
   */
  proformaByReference(asked: string): Promise<ProformaSummary | null> {
    this.assertNotLocked();
    if (this.unreachable) {
      return Promise.reject(
        SalesDataUnavailable.because('the source is unreachable'),
      );
    }
    const reference = this.aliases.get(asked) ?? asked;
    return Promise.resolve(
      this.answer.find((proforma) => proforma.reference === reference) ?? null,
    );
  }

  /** None for a pro-forma it holds, until `holdsLines`. */
  async proformaLines(
    asked: string,
    start: FinanceStartDate,
  ): Promise<ProformaLine[] | null> {
    this.linesAskedFrom.push(start.asString());
    const proforma = await this.proformaByReference(asked);
    return proforma === null ? null : [...this.lines];
  }

  invoicesLinkedSince(): Promise<LinkedInvoice[]> {
    this.assertNotLocked();
    if (this.unreachable) {
      return Promise.reject(
        SalesDataUnavailable.because('the source is unreachable'),
      );
    }
    this.invoiceReads += 1;
    const answered = [...this.invoices];
    return this.whileReading('invoices').then(() => answered);
  }

  invoicesOfProforma(reference: string): Promise<LinkedInvoice[]> {
    this.assertNotLocked();
    if (this.unreachable) {
      return Promise.reject(
        SalesDataUnavailable.because('the source is unreachable'),
      );
    }
    this.invoiceReads += 1;
    const answered = this.invoices.filter(
      (invoice) => invoice.proformaReference === reference,
    );
    return this.whileReading('invoices').then(() => answered);
  }

  invoicesWithoutProformaSince(): Promise<UnlinkedInvoice[]> {
    this.assertNotLocked();
    if (this.unreachable) {
      return Promise.reject(
        SalesDataUnavailable.because('the source is unreachable'),
      );
    }
    this.unlinkedReads += 1;
    return Promise.resolve([...this.unlinked]);
  }

  invoicesWithoutProformaOf(detailCode: string): Promise<UnlinkedInvoice[]> {
    this.assertNotLocked();
    if (this.unreachable) {
      return Promise.reject(
        SalesDataUnavailable.because('the source is unreachable'),
      );
    }
    this.unlinkedReadsOfCustomer += 1;
    return Promise.resolve(
      this.unlinked.filter(
        (invoice) => invoice.customer?.detailCode === detailCode,
      ),
    );
  }

  invoicesByReferences(
    references: readonly string[],
  ): Promise<UnlinkedInvoice[]> {
    this.assertNotLocked();
    if (this.unreachable) {
      return Promise.reject(
        SalesDataUnavailable.because('the source is unreachable'),
      );
    }
    this.invoicesAsked.push([...references]);
    return Promise.resolve(
      (this.held ?? this.unlinked).filter((invoice) =>
        references.includes(invoice.reference),
      ),
    );
  }

  receiptsSince(): Promise<Receipt[]> {
    return this.answerReceipts(() => this.receipts);
  }

  receiptsOfCustomer(detailCode: string): Promise<Receipt[]> {
    return this.answerReceipts(() =>
      this.receipts.filter(
        (receipt) => receipt.customer.detailCode === detailCode,
      ),
    );
  }

  receiptsByReferences(references: readonly string[]): Promise<Receipt[]> {
    return this.answerReceipts(() =>
      this.receipts.filter((receipt) => references.includes(receipt.reference)),
    );
  }

  returnsSince(): Promise<ReturnPart[]> {
    return this.answerReturns(() => this.returns);
  }

  returnsOfCustomer(detailCode: string): Promise<ReturnPart[]> {
    return this.answerReturns(() =>
      this.returns.filter((part) => part.customer?.detailCode === detailCode),
    );
  }

  returnsByReferences(references: readonly string[]): Promise<ReturnPart[]> {
    return this.answerReturns(() =>
      this.returns.filter((part) => references.includes(part.reference)),
    );
  }

  private answerReturns(answer: () => ReturnPart[]): Promise<ReturnPart[]> {
    this.assertNotLocked();
    if (this.unreachable) {
      return Promise.reject(
        SalesDataUnavailable.because('the source is unreachable'),
      );
    }
    this.returnReads += 1;
    return Promise.resolve([...answer()]);
  }

  private answerReceipts(answer: () => Receipt[]): Promise<Receipt[]> {
    this.assertNotLocked();
    if (this.unreachable) {
      return Promise.reject(
        SalesDataUnavailable.because('the source is unreachable'),
      );
    }
    this.receiptReads += 1;
    const answered = [...answer()];
    return this.whileReading('receipts').then(() => answered);
  }
}
