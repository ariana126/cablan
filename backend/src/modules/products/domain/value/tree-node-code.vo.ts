import { toAsciiDigits, ValueObject } from '@framework/domain';

/**
 * The code of a node in the product tree — a folder's or a product's own
 * segment of a full code such as `02/003/4/001/7`. Free text, trimmed, with
 * Persian/Arabic-Indic digits stored as English ones and leading zeros kept;
 * never `/`, the separator full codes are joined with.
 */
export class TreeNodeCode extends ValueObject {
  static readonly SEPARATOR = '/';

  private constructor(private readonly value: string) {
    super();
  }

  static fromString(code: string): TreeNodeCode {
    const normalised = toAsciiDigits(code.trim());
    if (!normalised) {
      throw new Error('A tree node code must not be empty');
    }
    if (normalised.includes(TreeNodeCode.SEPARATOR)) {
      throw new Error(
        `A tree node code must not contain "${TreeNodeCode.SEPARATOR}"`,
      );
    }
    return new TreeNodeCode(normalised);
  }

  public asString(): string {
    return this.value;
  }

  toString(): string {
    return this.value;
  }
}
