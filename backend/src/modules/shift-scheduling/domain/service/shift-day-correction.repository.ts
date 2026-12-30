import { EntityRepository } from '@framework/domain';

import { ShiftDayCorrection } from '../shift-day-correction.aggregate';

/** At most one correction per `dayStartsAt`; an implementation enforces it. */
export abstract class ShiftDayCorrectionRepository extends EntityRepository<ShiftDayCorrection> {
  abstract findByDayStart(
    dayStartsAt: Date,
  ): Promise<ShiftDayCorrection | null>;

  /** Every correction, in no particular order. */
  abstract list(): Promise<ShiftDayCorrection[]>;
}
