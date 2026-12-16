import { InMemoryTemporaryProductRegistrationRepository } from '@products/application/support/in-memory-temporary-product-registration-repository';

import { GetTemporaryProductRegistrationHandler } from './get-temporary-product-registration.handler';

describe('GetTemporaryProductRegistrationHandler', () => {
  it('answers whether temporary products can be registered, off at first', async () => {
    const registrations = new InMemoryTemporaryProductRegistrationRepository();
    const sut = new GetTemporaryProductRegistrationHandler(registrations);
    expect(await sut.execute()).toEqual({ enabled: false });

    registrations.seedEnabled();

    expect(await sut.execute()).toEqual({ enabled: true });
  });
});
