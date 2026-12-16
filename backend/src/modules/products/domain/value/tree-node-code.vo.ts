import { toAsciiDigits, ValueObject } from '@framework/domain';

/**
 * The code of a node in the product tree — a folder's or a product's own
 * segment of a full code such as `02/03/04/01/07`. The system gives it, and a
 * person may change it, within two digits: `01` to `99` (issue #148). A
 * stored one may be outside that rule: `TMP-<n>`, given to every product
 * carried over into the classification or registered without a family
 * (`temporary`), until its code is edited.
 */
export class TreeNodeCode extends ValueObject {
  static readonly SEPARATOR = '/';
  static readonly FIRST_NUMBER = 1;
  static readonly LAST_NUMBER = 99;
  /** What a person may set, once trimmed and in English digits. */
  static readonly PATTERN = /^(0[1-9]|[1-9]\d)$/;
  /**
   * At most nine digits, so that a number fits the column the last one issued
   * is kept in. A longer one, typed by hand long ago, counts as no number.
   */
  private static readonly TEMPORARY_PATTERN = /^TMP-([1-9]\d{0,8})$/;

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
   * A code as it is stored, `TMP-<n>` and older ones included, kept as it is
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

  /** `TMP-<n>`, the code of a product registered without a family. */
  static temporary(number: number): TreeNodeCode {
    if (!Number.isSafeInteger(number) || number < 1) {
      throw new Error(`A temporary code's number must be 1 or more: ${number}`);
    }
    return new TreeNodeCode(`TMP-${number}`);
  }

  /** The `n` of a `TMP-<n>`; `null` for any other code, `TMP-B<n>` included. */
  public temporaryNumber(): number | null {
    const match = TreeNodeCode.TEMPORARY_PATTERN.exec(this.value);
    return match === null ? null : Number(match[1]);
  }

  public asString(): string {
    return this.value;
  }

  toString(): string {
    return this.value;
  }
}
