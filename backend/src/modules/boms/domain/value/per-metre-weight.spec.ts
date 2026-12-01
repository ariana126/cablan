import { perMetreWeight, rescaledWeight } from './per-metre-weight';

// Lengths are whole centimetres; `SampleLength` builds on these two.
const cm = (centimetres: number): number => centimetres;

describe('perMetreWeight', () => {
  it.each([
    [5, 25, 20],
    [5, 100, 5],
    [30, 150, 20],
    [2, 25, 8],
    [3, 25, 12],
    [1.5, 50, 3],
    [1.75, 50, 3.5],
  ])(
    'a sample of %s g over %s cm weighs %s g per metre',
    (sampleGrams, centimetres, expected) => {
      expect(perMetreWeight(sampleGrams, cm(centimetres))).toBe(expected);
    },
  );

  it.each([
    [7, 30, 23.33],
    [2, 30, 6.67],
  ])(
    'a sample of %s g over %s cm is rounded to %s g per metre',
    (sampleGrams, centimetres, expected) => {
      expect(perMetreWeight(sampleGrams, cm(centimetres))).toBe(expected);
    },
  );

  it('an exact half is rounded up decimally: 0.1 g over 80 cm is 0.13 g per metre, not 0.12', () => {
    // Exact, not `toBeCloseTo`: the stored weight must be free of float noise.
    expect({ weight: perMetreWeight(0.1, cm(80)) }).toEqual({ weight: 0.13 });
  });

  it('an exact half binary floats hold just below it is still rounded up: 1.005 g over 100 cm is 1.01 g per metre', () => {
    // In doubles 1.005 × 100 is 100.49999999999999, which rounds to 1.00.
    expect({ weight: perMetreWeight(1.005, cm(100)) }).toEqual({
      weight: 1.01,
    });
  });
});

describe('rescaledWeight', () => {
  it('20 g per metre measured on 25 cm is 25 g per metre once the length is corrected to 20 cm', () => {
    expect(rescaledWeight(20, cm(25), cm(20))).toBe(25);
  });

  it('3 g per metre measured on 50 cm is 6 g per metre once the length is corrected to 25 cm', () => {
    expect(rescaledWeight(3, cm(50), cm(25))).toBe(6);
  });

  it('a rescaled weight is rounded half-up to 2 decimals', () => {
    // 10 × 20 ÷ 30 = 6.666…
    expect({ weight: rescaledWeight(10, cm(20), cm(30)) }).toEqual({
      weight: 6.67,
    });
  });
});
