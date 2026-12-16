import { TemporaryProductRegistrationMapper } from './temporary-product-registration.mapper';

describe('TemporaryProductRegistrationMapper', () => {
  it('round-trips the switch and the last number issued', () => {
    const row = {
      id: 'temporary-product-registration',
      enabled: true,
      lastNumber: 254,
    };

    expect(
      TemporaryProductRegistrationMapper.toPersistence(
        TemporaryProductRegistrationMapper.toDomain(row),
      ),
    ).toEqual(row);
  });
});
