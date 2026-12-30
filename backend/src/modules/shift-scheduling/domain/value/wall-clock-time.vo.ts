import { ValueObject } from '@framework/domain';

import { tehranClock } from '../tehran-time';

const CLOCK_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const MINUTES_PER_DAY = 1440;

/** A time of day on the factory's (Tehran) clock, `HH:mm`. */
export class WallClockTime extends ValueObject {
  private constructor(private readonly minutes: number) {
    super();
  }

  static fromString(text: string): WallClockTime {
    const match = CLOCK_TIME.exec(text);
    if (!match) {
      throw new Error(`Not an HH:mm time of day: ${text}`);
    }
    return new WallClockTime(Number(match[1]) * 60 + Number(match[2]));
  }

  /** What the Tehran clock reads at `instant`. */
  static inTehranOf(instant: Date): WallClockTime {
    return WallClockTime.fromString(tehranClock(instant));
  }

  /** `minutes` later, past midnight if need be. */
  plusMinutes(minutes: number): WallClockTime {
    return new WallClockTime((this.minutes + minutes) % MINUTES_PER_DAY);
  }

  /** Minutes from `earlier` until the clock next reads this time, 0–1439. */
  minutesSince(earlier: WallClockTime): number {
    return (this.minutes - earlier.minutes + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  }

  minutesSinceMidnight(): number {
    return this.minutes;
  }

  asString(): string {
    return `${pad(Math.floor(this.minutes / 60))}:${pad(this.minutes % 60)}`;
  }

  toString(): string {
    return this.asString();
  }
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}
