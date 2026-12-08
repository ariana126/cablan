import { DomainException } from '@framework/domain';

/**
 * The sales data could not be read — the source is down, unreachable or
 * refused the connection. Thrown by a `SalesDocuments` adapter; surfaces as
 * 503 `sales-data-unavailable`.
 */
export class SalesDataUnavailable extends DomainException {
  private constructor(message: string) {
    super(message);
  }

  static because(cause: string): SalesDataUnavailable {
    return new SalesDataUnavailable(`Sales data unavailable: ${cause}`);
  }
}
