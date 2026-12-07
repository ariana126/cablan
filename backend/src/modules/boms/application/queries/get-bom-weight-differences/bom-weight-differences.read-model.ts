import { MaterialWeightDifference } from '@boms/application/queries/material-weight-difference.read-model';

// The post-registration preview of one daily BOM ("پیش‌نمایش آنالیز روزانه"):
// every material line of its composition, in composition order, measured
// against the standard BOM it is pinned to (ADR 0011) — the same per-line
// numbers the dashboard shows for that BOM. `standardBomId` is that pin:
// `null` while its MI has no standard BOM, every line's standard weight and
// difference `null` with it.
export class BomWeightDifferences {
  constructor(
    public readonly lines: MaterialWeightDifference[],
    public readonly standardBomId: string | null,
  ) {}
}
