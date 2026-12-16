import { ProductFullNameEmpty } from '../exceptions/product-full-name-empty.exception';
import { TemporaryProductName } from './temporary-product-name.vo';

describe('TemporaryProductName', () => {
  it.each([
    ['کابل NYY', 'کابل NYY *'],
    ['کابل NYY *', 'کابل NYY *'],
    ['کابل NYY*', 'کابل NYY *'],
    ['  کابل NYY  ', 'کابل NYY *'],
    ['کابل NYY   * ', 'کابل NYY *'],
    // The carry-over of issue #149 made such names.
    ['کابل NYY * *', 'کابل NYY * *'],
    ['کابل * مس', 'کابل * مس *'],
    ['کابل ۴×٦', 'کابل 4×6 *'],
  ])('typed «%s», is «%s»', (typed, expected) => {
    const sut = TemporaryProductName.fromString(typed);

    expect(sut.asFullName().asString()).toBe(expected);
  });

  it('is a name given by hand', () => {
    const sut = TemporaryProductName.fromString('کابل NYY');

    expect(sut.asFullName().naming()).toBe('manual');
  });

  it.each(['', ' '.repeat(3), '*', ' * '])(
    'refuses «%s», empty but for its star',
    (typed) => {
      expect(() => TemporaryProductName.fromString(typed)).toThrow(
        ProductFullNameEmpty.create(),
      );
    },
  );
});
