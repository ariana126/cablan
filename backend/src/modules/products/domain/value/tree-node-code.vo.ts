import { toAsciiDigits, ValueObject } from '@framework/domain';

/**
 * The code of a node in the product tree — a folder's or a product's own
 * segment of a full code such as `02/03/04/01/07`. The system gives it, and a
 * person may change it, within two digits: `01` to `99` (issue #148). A
 * stored one may be older than that rule: `tmp-<n>`, given to every node that
 * existed when it came, until its code is edited or the node moves.
 */
export class TreeNodeCode extends ValueObject {
  static readonly SEPARATOR = '/';
  static readonly FIRST_NUMBER = 1;
  static readonly LAST_NUMBER = 99;
  /** What a person may set, once trimmed and in English digits. */
  static readonly PATTERN = /^(0[1-9]|[1-9]\d)$/;

  private constructor(private readonly value: string) {
    super();
  }

  /** A code set by a person: two digits, Persian ones stored as English. */
  static fromString(code: string): TreeNodeCode {
    const normalised = toAsciiDigits(code.trim());
    if (!TreeNodeCode.PATTERN.test(normalised)) {
      throw new Error(`A tree node code must be 01 to 99, got "${code}"`);
    }
    return new TreeNodeCode(normalised);
  }

  /**
   * A code as it is stored, `tmp-<n>` and older ones included, kept as it is
   * — for rehydration only, never for what a person typed.
   */
  static fromStored(code: string): TreeNodeCode {
    if (!code.trim()) {
      throw new Error('A tree node code must not be empty');
    }
    if (code.includes(TreeNodeCode.SEPARATOR)) {
      throw new Error(
        `A tree node code must not contain "${TreeNodeCode.SEPARATOR}"`,
      );
    }
    return new TreeNodeCode(code);
  }

  static ofNumber(number: number): TreeNodeCode {
    if (
      !Number.isInteger(number) ||
      number < TreeNodeCode.FIRST_NUMBER ||
      number > TreeNodeCode.LAST_NUMBER
    ) {
      throw new Error(`A tree node code's number must be 1 to 99: ${number}`);
    }
    return new TreeNodeCode(String(number).padStart(2, '0'));
  }

  public asString(): string {
    return this.value;
  }

  toString(): string {
    return this.value;
  }
}
