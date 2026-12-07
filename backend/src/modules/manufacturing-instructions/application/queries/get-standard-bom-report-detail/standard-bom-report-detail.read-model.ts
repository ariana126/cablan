import { StandardBomDetailComponentItem } from '@manufacturing-instructions/application/queries/get-standard-bom-detail/standard-bom-detail.read-model';

/** The full detail of one standard BOM for the report's dialog, its total weight included. */
export class StandardBomReportDetail {
  constructor(
    public readonly id: string,
    public readonly manufacturingInstructionId: string,
    public readonly miCode: string,
    public readonly productName: string,
    public readonly standardLength: number,
    public readonly active: boolean,
    public readonly description: string | null,
    /** ISO 8601. */
    public readonly registeredAt: string,
    public readonly isCurrent: boolean,
    public readonly components: StandardBomDetailComponentItem[],
    public readonly totalWeight: number,
  ) {}
}
