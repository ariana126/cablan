import { toAsciiDigits, ValueObject } from '@framework/domain';

export type ShiftKind = 'morning' | 'evening' | 'night' | 'closed' | 'custom';

const PRESETS: ReadonlyMap<string, ShiftKind> = new Map([
  ['صبح', 'morning'],
  ['عصر', 'evening'],
  ['شب', 'night'],
  ['تعطیل', 'closed'],
]);
const CLOSED = 'تعطیل';
const MAX_LENGTH = 50;

/**
 * What a shift is called: one of the four preset words, or a custom name. The
 * text alone says which, so a stored or typed name needs no kind beside it.
 */
export class ShiftName extends ValueObject {
  private constructor(
    private readonly text: string,
    public readonly kind: ShiftKind,
  ) {
    super();
  }

  static of(text: string): ShiftName {
    const name = toAsciiDigits(text.trim());
    if (!name) {
      throw new Error('Shift name must not be empty');
    }
    if (name.length > MAX_LENGTH) {
      throw new Error(`Shift name must be at most ${MAX_LENGTH} characters`);
    }
    return new ShiftName(name, PRESETS.get(name) ?? 'custom');
  }

  static closed(): ShiftName {
    return ShiftName.of(CLOSED);
  }

  get customName(): string | undefined {
    return this.kind === 'custom' ? this.text : undefined;
  }

  asString(): string {
    return this.text;
  }

  toString(): string {
    return this.text;
  }
}
