import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { ProformaEnding } from '@finance/domain/value/proforma-ending';

import { ProformaEndingReading } from './proforma-link.read-model';

/** An ending of `record` as the pages show it, its obligations by title. */
export function endingReading(
  record: ProformaStatus,
  ending: ProformaEnding,
): ProformaEndingReading {
  const titles = new Map(
    record
      .obligations()
      .map((obligation) => [obligation.id.asString(), obligation.termTitle]),
  );
  return {
    blockedBy: ending.blockedBy,
    released: ending.released,
    toCredit: ending.toCredit,
    rows: ending.rows.map(({ obligationId, released, freed }) => ({
      obligationId,
      title: titles.get(obligationId) ?? obligationId,
      released,
      toCredit: freed,
    })),
  };
}
