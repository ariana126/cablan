import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';

import { ReportBomsDto } from './report-boms.dto';

function validationErrors(
  body: Record<string, unknown>,
): Promise<ValidationError[]> {
  return validate(plainToInstance(ReportBomsDto, body));
}

describe('ReportBomsDto', () => {
  it('accepts a request with no filters at all', async () => {
    const errors = await validationErrors({ page: 1, pageSize: 20 });

    expect(errors).toHaveLength(0);
  });

  it('rejects a missing page', async () => {
    const errors = await validationErrors({ pageSize: 20 });

    expect(errors.some((error) => error.property === 'page')).toBe(true);
  });

  it('rejects a missing pageSize', async () => {
    const errors = await validationErrors({ page: 1 });

    expect(errors.some((error) => error.property === 'pageSize')).toBe(true);
  });

  it('rejects a non-positive page', async () => {
    const errors = await validationErrors({ page: 0, pageSize: 20 });

    expect(errors.some((error) => error.property === 'page')).toBe(true);
  });

  // The absent-vs-empty distinction is what tells "reselect all" (the filter
  // key is dropped) apart from "deselect all" (the filter key is sent as
  // `[]`) — see reporting-bom.feature's own rules for both. `transform: true`
  // must not collapse one into the other.
  it('leaves an omitted filter field as undefined, not an empty array', () => {
    const dto = plainToInstance(ReportBomsDto, { page: 1, pageSize: 20 });

    expect(dto.filters).toBeUndefined();
  });

  it('leaves an empty array filter field as an empty array', () => {
    const dto = plainToInstance(ReportBomsDto, {
      page: 1,
      pageSize: 20,
      filters: { productNames: [] },
    });

    expect(dto.filters?.productNames).toEqual([]);
  });

  it('accepts a fully populated set of filters', async () => {
    const errors = await validationErrors({
      page: 1,
      pageSize: 20,
      filters: {
        orderNumbers: ['ORD-2001'],
        trackingNumbers: ['TRK-3001'],
        componentNames: ['مغزی'],
        miCodes: ['1001'],
        productNames: ['کابل شبکه U/UTP 0.42 LEGRAND'],
        registeredByUsers: ['نیکروش'],
        registeredAtFrom: '2026-06-21T00:00:00.000Z',
        registeredAtTo: '2026-06-26T00:00:00.000Z',
      },
    });

    expect(errors).toHaveLength(0);
  });

  it('rejects a malformed registeredAtFrom', async () => {
    const errors = await validationErrors({
      page: 1,
      pageSize: 20,
      filters: { registeredAtFrom: 'not-a-date' },
    });

    expect(errors.some((error) => error.property === 'filters')).toBe(true);
  });

  it('rejects a non-string entry in a filter array', async () => {
    const errors = await validationErrors({
      page: 1,
      pageSize: 20,
      filters: { productNames: [123] },
    });

    expect(errors.some((error) => error.property === 'filters')).toBe(true);
  });

  it('accepts approval-status and reviewer filters', async () => {
    const errors = await validationErrors({
      page: 1,
      pageSize: 20,
      filters: {
        approvalStatuses: ['pending', 'approved', 'rejected'],
        reviewers: [],
      },
    });

    expect(errors).toHaveLength(0);
  });

  it('rejects an approval status outside pending/approved/rejected', async () => {
    const errors = await validationErrors({
      page: 1,
      pageSize: 20,
      filters: { approvalStatuses: ['unapproved'] },
    });

    expect(errors.some((error) => error.property === 'filters')).toBe(true);
  });

  it('rejects a non-string order number', async () => {
    const errors = await validationErrors({
      page: 1,
      pageSize: 20,
      filters: { orderNumbers: [2001] },
    });

    expect(errors.some((error) => error.property === 'filters')).toBe(true);
  });

  it('rejects a non-string tracking number', async () => {
    const errors = await validationErrors({
      page: 1,
      pageSize: 20,
      filters: { trackingNumbers: [3001] },
    });

    expect(errors.some((error) => error.property === 'filters')).toBe(true);
  });

  it('keeps an empty tracking number list as an empty array', () => {
    const dto = plainToInstance(ReportBomsDto, {
      page: 1,
      pageSize: 20,
      filters: { trackingNumbers: [] },
    });

    expect(dto.filters?.trackingNumbers).toEqual([]);
  });

  it('rejects a non-string reviewer', async () => {
    const errors = await validationErrors({
      page: 1,
      pageSize: 20,
      filters: { reviewers: [42] },
    });

    expect(errors.some((error) => error.property === 'filters')).toBe(true);
  });
});

function shiftErrorsOf(shifts: unknown): Promise<ValidationError[]> {
  return validate(
    plainToInstance(ReportBomsDto, {
      page: 1,
      pageSize: 20,
      filters: { shifts },
    }),
    { forbidNonWhitelisted: true, whitelist: true },
  );
}

describe('ReportBomsDto shift filter', () => {
  const morning = { date: '1403/05/01', name: 'صبح' };

  it.each([
    ['one shift', [morning]],
    ['an empty list, which means match nothing', []],
    ['400 shifts', Array.from({ length: 400 }, () => morning)],
  ])('accepts %s', async (_case, shifts) => {
    expect(await shiftErrorsOf(shifts)).toHaveLength(0);
  });

  it.each([
    ['401 shifts', Array.from({ length: 401 }, () => morning)],
    ['a value that is not a list', morning],
    ['a date written with dashes', [{ date: '1403-05-01', name: 'صبح' }]],
    ['an empty name', [{ date: '1403/05/01', name: '' }]],
    ['a name that is not a string', [{ date: '1403/05/01', name: 1 }]],
    ['a shift with no date', [{ name: 'صبح' }]],
    ['an entry that is a list', [[]]],
    ['an entry that is not an object', ['صبح']],
  ])('rejects %s', async (_case, shifts) => {
    const errors = await shiftErrorsOf(shifts);

    expect(errors.map((error) => error.property)).toEqual(['filters']);
  });
});
