import { toAsciiDigits, ValueObject } from '@framework/domain';

/**
 * The one normalisation of a name in the product tree, a folder's or a
 * product's: trimmed, Persian/Arabic-Indic digits as English ones; case and
 * inner spaces kept. Whether the result may be empty is each value object's
 * to say.
 */
export function normaliseTreeNodeName(name: string): string {
  return toAsciiDigits(name.trim());
}

/**
 * The name of a product family, an attribute or one of its values — and so of
 * the folder the product tree makes of a family or a value. Trimmed, with Persian/Arabic-Indic digits stored as
 * English ones; otherwise kept as typed and compared exactly, like a
 * product's name.
 */
export class TreeNodeName extends ValueObject {
  private constructor(private readonly value: string) {
    super();
  }

  static fromString(name: string): TreeNodeName {
    const normalised = normaliseTreeNodeName(name);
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
