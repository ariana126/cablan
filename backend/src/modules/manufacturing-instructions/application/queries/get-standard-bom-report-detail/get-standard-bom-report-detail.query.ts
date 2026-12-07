import { Identity } from '@framework/domain';

/** The standard-BOM report's «مشاهده جزئیات» of one standard BOM, by its id (ADR 0011). */
export class GetStandardBomReportDetailQuery {
  constructor(public readonly standardBomId: Identity) {}
}
