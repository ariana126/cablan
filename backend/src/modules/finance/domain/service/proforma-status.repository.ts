import { ProformaStatus } from '../proforma-status.aggregate';

/**
 * Where pro-forma status records are kept (finance's own tables). A record
 * holds the sales data's reference only, never what the sales data says.
 */
export abstract class ProformaStatusRepository {
  /** The record of the pro-forma with this reference; `null` when untouched. */
  abstract find(reference: string): Promise<ProformaStatus | null>;

  /**
   * Writes the record as its moves since load leave it, and dispatches its
   * events, in one transaction (ADR 0007). Refuses a lost update — the
   * record was created or moved by someone else since it was loaded — as
   * `ProformaStatusChanged`, writing nothing.
   */
  abstract save(status: ProformaStatus): Promise<void>;
}
