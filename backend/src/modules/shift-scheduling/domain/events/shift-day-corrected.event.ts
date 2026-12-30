import { DomainEvent } from '@framework/domain';

import { ShiftSnapshot } from './shift.snapshot';

// `before` and `after` are how the whole day read, gaps included as «تعطیل».
export class ShiftDayCorrected implements DomainEvent {
  constructor(
    public readonly correctionId: string,
    // The Jalali date the day starts on, `1405/10/16`.
    public readonly date: string,
    public readonly before: readonly ShiftSnapshot[],
    public readonly after: readonly ShiftSnapshot[],
  ) {}
}
