import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { ListAuditLogDto } from './list-audit-log.dto';

const problemsOf = (shift: unknown) =>
  validate(
    plainToInstance(ListAuditLogDto, {
      page: 1,
      pageSize: 20,
      filters: { shift },
    }),
    { whitelist: true, forbidNonWhitelisted: true },
  );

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

  describe('the shift filter', () => {
    it('is a day and a name', async () => {
      expect(await problemsOf({ date: '1405/10/16', name: 'شب' })).toEqual([]);
    });

    it.each([
      ['a day written with dashes', { date: '1405-10-16', name: 'شب' }, 'date'],
      ['a day in Persian digits', { date: '۱۴۰۵/۱۰/۱۶', name: 'شب' }, 'date'],
      ['no day', { name: 'شب' }, 'date'],
      ['an empty name', { date: '1405/10/16', name: '' }, 'name'],
      ['no name', { date: '1405/10/16' }, 'name'],
      [
        'a property it does not have',
        { date: '1405/10/16', name: 'شب', programId: '1' },
        'programId',
      ],
    ])('is refused with %s', async (_case, shift, property) => {
      const [filters] = await problemsOf(shift);

      expect(
        filters.children?.[0].children?.map((problem) => problem.property),
      ).toEqual([property]);
    });

    it.each([
      ['an empty list', []],
      ['a text', 'شب 1405/10/16'],
    ])('is refused as %s', async (_case, shift) => {
      const [filters] = await problemsOf(shift);

      expect(Object.keys(filters.children?.[0].constraints ?? {})).toContain(
        'isObject',
      );
    });
  });
});
