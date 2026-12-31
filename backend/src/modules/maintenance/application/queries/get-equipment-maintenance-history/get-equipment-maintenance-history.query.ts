import { ShiftRef } from '@framework/application';
import { Identity } from '@framework/domain';

export class GetEquipmentMaintenanceHistoryQuery {
  constructor(
    public readonly equipmentId: Identity,
    /**
     * Only the jobs performed during one of these shifts and the missed
     * occurrences due on one of their dates; `[]` is none, `null` is no
     * filter. Not together with `range`.
     */
    public readonly shifts: ShiftRef[] | null = null,
    /**
     * Only the jobs performed from `from` through `to`, and the missed
     * occurrences due from the Tehran day of the one through that of the
     * other; `null` is no filter.
     */
    public readonly range: { from: Date; to: Date } | null = null,
  ) {}
}
