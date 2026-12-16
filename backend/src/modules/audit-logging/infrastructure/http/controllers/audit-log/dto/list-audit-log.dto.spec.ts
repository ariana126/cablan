import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { ListAuditLogDto } from './list-audit-log.dto';

describe('ListAuditLogDto', () => {
  // The switch of temporary products (issue #152) is one record for the whole
  // system, with a fixed id instead of a uuid.
  it('filters by a record whose id is no uuid, and by its type and actions', async () => {
    const sut = plainToInstance(ListAuditLogDto, {
      page: 1,
      pageSize: 20,
      filters: {
        recordId: 'temporary-product-registration',
        recordTypes: ['TemporaryProductRegistration'],
        actions: ['Activated', 'Deactivated', 'RegisteredTemporarily'],
      },
    });

    expect(
      await validate(sut, { whitelist: true, forbidNonWhitelisted: true }),
    ).toEqual([]);
  });
});
