import { WeightRoundsToNothing } from '../exceptions/weight-rounds-to-nothing.exception';
import { SampleLength } from './sample-length.vo';
import { Weight } from './weight.vo';

// What `act` throws — `toThrow()` cannot take an exception class whose
// constructor is private, as the domain's named-constructor exceptions are.
function errorThrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('SampleLength', () => {
  it('a sample of 150 cm is accepted — there is no upper bound', () => {
    expect(SampleLength.ofCentimetres(150).centimetres()).toBe(150);
  });

  it.each([0, -10, 25.5, Number.NaN])('%s cm is refused', (centimetres) => {
    expect(() => SampleLength.ofCentimetres(centimetres)).toThrow();
  });

  it('two lengths of the same centimetres are equal', () => {
    expect(
      SampleLength.ofCentimetres(25).equals(SampleLength.ofCentimetres(25)),
    ).toBe(true);
  });

  it('gives the weight of one metre of a sample weight', () => {
    expect(
      SampleLength.ofCentimetres(25).perMetreOf(Weight.ofGrams(5)).asGrams(),
    ).toBe(20);
  });

  it('refuses a sample weight whose weight per metre rounds to nothing', () => {
    expect(
      errorThrownBy(() =>
        SampleLength.ofCentimetres(100).perMetreOf(Weight.ofGrams(0.004)),
      ),
    ).toBeInstanceOf(WeightRoundsToNothing);
  });

  it('rescales a weight per metre measured on it to a corrected length', () => {
    expect(
      SampleLength.ofCentimetres(50)
        .rescaledWeight(Weight.ofGrams(3), SampleLength.ofCentimetres(25))
        .asGrams(),
    ).toBe(6);
  });

  it('refuses a weight per metre rescaled to nothing', () => {
    expect(
      errorThrownBy(() =>
        SampleLength.ofCentimetres(1).rescaledWeight(
          Weight.ofGrams(0.01),
          SampleLength.ofCentimetres(1000),
        ),
      ),
    ).toBeInstanceOf(WeightRoundsToNothing);
  });
});
