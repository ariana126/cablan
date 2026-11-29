import { toAsciiDigits, ValueObject } from '@framework/domain';

/**
 * The name of a folder in the product tree — its own segment of the full
 * names below it. Trimmed, with Persian/Arabic-Indic digits stored as
 * English ones; otherwise kept as typed and compared exactly, like a
 * product's name.
 */
export class TreeNodeName extends ValueObject {
  private constructor(private readonly value: string) {
    super();
  }

  static fromString(name: string): TreeNodeName {
    const normalised = toAsciiDigits(name.trim());
    if (!normalised) {
      throw new Error('A tree node name must not be empty');
    }
    return new TreeNodeName(normalised);
  }

  public asString(): string {
    return this.value;
  }

  toString(): string {
    return this.value;
  }
}
