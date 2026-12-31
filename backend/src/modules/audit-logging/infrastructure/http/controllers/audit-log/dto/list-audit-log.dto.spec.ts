import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { ListAuditLogDto } from './list-audit-log.dto';

const problemsOf = (filters: Record<string, unknown>) =>
  validate(
    plainToInstance(ListAuditLogDto, { page: 1, pageSize: 20, filters }),
    { whitelist: true, forbidNonWhitelisted: true },
  );

const NIGHT = { date: '1405/10/16', name: 'شب' };

const constraintsOfShifts = async (shifts: unknown) => {
  const [filters] = await problemsOf({ shifts });
  return Object.keys(filters.children?.[0].constraints ?? {});
};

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
    it.each([
      ['one shift', [NIGHT]],
      ['several', [NIGHT, { date: '1405/10/17', name: 'صبح' }]],
      ['none', []],
      ['as many as 400', Array.from({ length: 400 }, () => NIGHT)],
    ])('is a list of days and names: %s', async (_case, shifts) => {
      expect(await problemsOf({ shifts })).toEqual([]);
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
    ])('is refused with %s in any item', async (_case, shift, property) => {
      const [filters] = await problemsOf({ shifts: [NIGHT, shift] });

      const item = filters.children?.[0].children?.[0];
      expect(item?.property).toBe('1');
      expect(item?.children?.map((problem) => problem.property)).toEqual([
        property,
      ]);
    });

    it.each([
      ['one shift not in a list', NIGHT],
      ['a text', 'شب 1405/10/16'],
    ])('is refused as %s', async (_case, shifts) => {
      expect(await constraintsOfShifts(shifts)).toContain('isArray');
    });

    it.each([
      ['a list', [[]]],
      ['nothing', [null]],
      ['a text', ['شب 1405/10/16']],
    ])('is refused with %s for an item', async (_case, shifts) => {
      expect(await constraintsOfShifts(shifts)).toContain('isObject');
    });

    it('is refused with more than 400 shifts', async () => {
      const shifts = Array.from({ length: 401 }, () => NIGHT);

      expect(await constraintsOfShifts(shifts)).toContain('arrayMaxSize');
    });

    it('is no longer taken as `shift`, one shift by itself', async () => {
      const [filters] = await problemsOf({ shift: NIGHT });

      expect(filters.children?.map((problem) => problem.property)).toEqual([
        'shift',
      ]);
      expect(Object.keys(filters.children?.[0].constraints ?? {})).toContain(
        'whitelistValidation',
      );
    });
  });
});
