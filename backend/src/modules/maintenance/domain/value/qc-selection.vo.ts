import { ValueObject } from '@framework/domain';

/** Half-open: `start` is in it, `end` is not. */
export interface QcStretch {
  readonly start: Date;
  readonly end: Date;
}

const HOUR = 60 * 60 * 1000;

/**
 * What a QC read covers in time: stretches in time order with time between
 * them, the instant its figures are measured to (`to`), and whether that
 * instant is now (`endsNow`).
 *
 * A stretch still running ends a millisecond after now, so that a record made
 * at this very instant is in it.
 */
export class QcSelection extends ValueObject {
  private constructor(
    readonly stretches: readonly QcStretch[],
    readonly to: Date,
    readonly endsNow: boolean,
  ) {
    super();
  }

  /**
   * Shift windows as they stand at `now`: those that touch make one stretch,
   * one that hasn't started is left out, one still running stops at now.
   */
  static ofWindows(windows: readonly QcStretch[], now: Date): QcSelection {
    // Merged before clipping: the last stretch then has the latest end, even
    // one of a window that hasn't started.
    const joined = merged(
      windows.toSorted(
        (left, right) => left.start.getTime() - right.start.getTime(),
      ),
    );
    const lastEnd = joined.at(-1)?.end;
    const endsNow = lastEnd !== undefined && lastEnd > now;
    const started = joined
      .filter((stretch) => stretch.start <= now)
      .map(({ start, end }) => ({
        start,
        end: end > now ? justAfter(now) : end,
      }));
    return new QcSelection(started, endsNow ? now : (lastEnd ?? now), endsNow);
  }

  /** A free range, both ends inclusive. */
  static ofRange(from: Date, to: Date): QcSelection {
    return new QcSelection([{ start: from, end: justAfter(to) }], to, false);
  }

  /** The `hours` up to and including `now`. */
  static lastHours(hours: number, now: Date): QcSelection {
    const start = new Date(now.getTime() - hours * HOUR);
    return new QcSelection([{ start, end: justAfter(now) }], now, true);
  }

  /** Where it starts; `to` when it has no stretch. */
  get from(): Date {
    return this.stretches[0]?.start ?? this.to;
  }

  /** More than one stretch: the time between them is not measured. */
  get separate(): boolean {
    return this.stretches.length > 1;
  }

  /** The position of the stretch holding `instant`, `null` if none does. */
  stretchOf(instant: Date): number | null {
    const index = this.stretches.findIndex(
      ({ start, end }) => instant >= start && instant < end,
    );
    return index === -1 ? null : index;
  }
}

function justAfter(instant: Date): Date {
  return new Date(instant.getTime() + 1);
}

function later(left: Date, right: Date): Date {
  return left > right ? left : right;
}

/** `windows`, in order of start, with those that touch joined. */
function merged(windows: readonly QcStretch[]): QcStretch[] {
  const stretches: QcStretch[] = [];
  for (const window of windows) {
    const previous = stretches.at(-1);
    if (previous && window.start <= previous.end) {
      stretches[stretches.length - 1] = {
        start: previous.start,
        end: later(previous.end, window.end),
      };
    } else {
      stretches.push(window);
    }
  }
  return stretches;
}
