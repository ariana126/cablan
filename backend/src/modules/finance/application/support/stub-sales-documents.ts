import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';

/**
 * `SalesDocuments` for unit specs: answers whatever it was given, unfiltered —
 * a leaky source — or fails as unreachable.
 */
export class StubSalesDocuments implements SalesDocuments {
  private answer: ProformaSummary[] = [];
  private readonly aliases = new Map<string, string>();
  private unreachable = false;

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

  becomesUnreachable(): void {
    this.unreachable = true;
  }

  proformasSince(): Promise<ProformaSummary[]> {
    if (this.unreachable) {
      return Promise.reject(
        SalesDataUnavailable.because('the source is unreachable'),
      );
    }
    return Promise.resolve([...this.answer]);
  }

  /**
   * The one given with this reference (or the one an alias resolves to),
   * unfiltered by the start date.
   */
  proformaByReference(asked: string): Promise<ProformaSummary | null> {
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
}
