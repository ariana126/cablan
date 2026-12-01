import { ValueObject } from '@framework/domain';

import { WeightRoundsToNothing } from '../exceptions/weight-rounds-to-nothing.exception';
import { perMetreWeight, rescaledWeight } from './per-metre-weight';
import { Weight } from './weight.vo';

/**
 * The length of the cable sample a daily BOM was weighed on («طول نمونه»),
 * in whole centimetres (issue #143). A sample has a length: a whole number of
 * centimetres above zero, with no upper bound. It is the one owner of the
 * per-metre rule: the weight of one metre of a sample weight, and of a
 * per-metre weight once the length is corrected — each refused
 * (`WeightRoundsToNothing`) when it rounds to nothing at 2 decimals.
 *
 * Like the module's other value objects it throws a plain `Error` for an
 * invalid length: the DTOs refuse an empty, zero, negative or fractional
 * length as a 400 before one is built from a request.
 */
export class SampleLength extends ValueObject {
  private constructor(private readonly value: number) {
    super();
  }

  static ofCentimetres(centimetres: number): SampleLength {
    if (!Number.isInteger(centimetres) || centimetres <= 0) {
      throw new Error(
        'A sample length must be a whole number of centimetres above zero',
      );
    }
    return new SampleLength(centimetres);
  }

  public centimetres(): number {
    return this.value;
  }

  /** The weight of one metre of `sample`, weighed on this length. */
  public perMetreOf(sample: Weight): Weight {
    return SampleLength.weighing(perMetreWeight(sample.asGrams(), this.value));
  }

  /**
   * `perMetre`, measured on a sample of this length, once the length is
   * corrected to `corrected`: in proportion.
   */
  public rescaledWeight(perMetre: Weight, corrected: SampleLength): Weight {
    return SampleLength.weighing(
      rescaledWeight(perMetre.asGrams(), this.value, corrected.value),
    );
  }

  public toString(): string {
    return String(this.value);
  }

  private static weighing(grams: number): Weight {
    if (grams <= 0) {
      throw WeightRoundsToNothing.create();
    }
    return Weight.ofGrams(grams);
  }
}
