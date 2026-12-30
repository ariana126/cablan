import { Clock } from '@framework/domain';

/** A clock held at one instant. */
export class FixedClock extends Clock {
  constructor(private readonly instant: Date) {
    super();
  }

  now(): Date {
    return this.instant;
  }
}
