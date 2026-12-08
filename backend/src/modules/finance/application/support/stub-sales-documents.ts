import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';

/**
 * `SalesDocuments` for unit specs: answers whatever it was given, unfiltered —
 * a leaky source — or fails as unreachable.
 */
export class StubSalesDocuments implements SalesDocuments {
  private answer: ProformaSummary[] = [];
  private unreachable = false;

  answers(...proformas: ProformaSummary[]): void {
    this.answer = proformas;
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
}
