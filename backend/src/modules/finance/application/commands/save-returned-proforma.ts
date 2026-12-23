import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';

/** Saves the pro-forma a return decision or its undo changed (area 7); a lost race reads as `ProformaChanged`, as every write by version. */
export async function saveReturnedProforma(
  statuses: ProformaStatusRepository,
  record: ProformaStatus,
): Promise<void> {
  try {
    await statuses.save(record);
  } catch (error) {
    if (error instanceof ProformaStatusChanged) {
      throw new ProformaChanged(record.reference());
    }
    throw error;
  }
}
