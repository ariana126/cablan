import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';

import { DashboardProductsDto } from './dashboard-products.dto';
import { ProductDailyBomsDto } from './product-daily-boms.dto';

function validationErrors(
  body: Record<string, unknown>,
): Promise<ValidationError[]> {
  return validate(plainToInstance(DashboardProductsDto, body));
}

describe('DashboardProductsDto', () => {
  it('accepts an empty body — from/to are both optional', async () => {
    const errors = await validationErrors({});

    expect(errors).toHaveLength(0);
  });

  it('accepts a from-only body', async () => {
    const errors = await validationErrors({
      from: '2026-06-21T00:00:00.000Z',
    });

    expect(errors).toHaveLength(0);
  });

  it('accepts a to-only body', async () => {
    const errors = await validationErrors({
      to: '2026-06-26T00:00:00.000Z',
    });

    expect(errors).toHaveLength(0);
  });

  it('accepts a fully populated body', async () => {
    const errors = await validationErrors({
      from: '2026-06-21T00:00:00.000Z',
      to: '2026-06-26T00:00:00.000Z',
    });

    expect(errors).toHaveLength(0);
  });

  it('rejects a malformed `from`', async () => {
    const errors = await validationErrors({ from: 'not-a-date' });

    expect(errors.some((error) => error.property === 'from')).toBe(true);
  });

  it('rejects a malformed `to`', async () => {
    const errors = await validationErrors({ to: 'not-a-date' });

    expect(errors.some((error) => error.property === 'to')).toBe(true);
  });

  // The absent-vs-empty distinction is what the repository's "absent
  // means unfiltered" semantics rely on: a missing key must stay
  // `undefined`, not be coerced into `[]`/a default Date. `transform:
  // true` must not collapse the two.
  it('leaves an omitted `from`/`to` as undefined, not coerced to a default', () => {
    const dto = plainToInstance(DashboardProductsDto, {});

    expect(dto.from).toBeUndefined();
    expect(dto.to).toBeUndefined();
  });
});

// Both dashboard reads take the report's approval filters (`BomReportFiltersDto`) with the
// same validation, so one table covers both bodies.
describe.each([
  ['DashboardProductsDto', DashboardProductsDto],
  ['ProductDailyBomsDto', ProductDailyBomsDto],
])('%s approval filters', (_name, dtoClass) => {
  function errorsOf(body: Record<string, unknown>): Promise<ValidationError[]> {
    return validate(plainToInstance(dtoClass, body));
  }

  it('accepts approval statuses and reviewers alongside the date range', async () => {
    const errors = await errorsOf({
      from: '2026-06-21T00:00:00.000Z',
      to: '2026-06-26T00:00:00.000Z',
      approvalStatuses: ['pending', 'approved', 'rejected'],
      reviewers: ['مصطفی', ''],
    });

    expect(errors).toHaveLength(0);
  });

  it('accepts empty approval filters — they mean match nothing', async () => {
    const errors = await errorsOf({ approvalStatuses: [], reviewers: [] });

    expect(errors).toHaveLength(0);
  });

  it('rejects an unknown approval status, the retired unapproved among them', async () => {
    const errors = await errorsOf({ approvalStatuses: ['unapproved'] });

    expect(errors.some((error) => error.property === 'approvalStatuses')).toBe(
      true,
    );
  });

  it('rejects approval statuses that are not a list', async () => {
    const errors = await errorsOf({ approvalStatuses: 'approved' });

    expect(errors.some((error) => error.property === 'approvalStatuses')).toBe(
      true,
    );
  });

  it('rejects a reviewer that is not a string', async () => {
    const errors = await errorsOf({ reviewers: [42] });

    expect(errors.some((error) => error.property === 'reviewers')).toBe(true);
  });

  it('keeps an omitted approval filter undefined and an empty one empty', () => {
    const dto = plainToInstance(dtoClass, { reviewers: [] });

    expect(dto.approvalStatuses).toBeUndefined();
    expect(dto.reviewers).toEqual([]);
  });
});

// As the app's `ValidationPipe` reads a body: an unknown property is an error.
function strictErrorsOf(
  dtoClass: new () => DashboardProductsDto | ProductDailyBomsDto,
  body: Record<string, unknown>,
): Promise<ValidationError[]> {
  return validate(plainToInstance(dtoClass, body), {
    forbidNonWhitelisted: true,
    whitelist: true,
  });
}

// Both dashboard reads take the same two free-text number searches.
describe.each([
  ['DashboardProductsDto', DashboardProductsDto],
  ['ProductDailyBomsDto', ProductDailyBomsDto],
])('%s number searches', (_name, dtoClass) => {
  const errorsOf = (body: Record<string, unknown>) =>
    strictErrorsOf(dtoClass, body);

  it('accepts an order number and a tracking number alongside the other filters', async () => {
    const errors = await errorsOf({
      from: '2026-06-21T00:00:00.000Z',
      approvalStatuses: ['pending'],
      orderNumber: 'ORD-20',
      trackingNumber: 'TRK-600',
    });

    expect(errors).toHaveLength(0);
  });

  it('accepts blank searches — they mean unfiltered', async () => {
    const errors = await errorsOf({ orderNumber: '', trackingNumber: '  ' });

    expect(errors).toHaveLength(0);
  });

  it('rejects an order number that is not a string', async () => {
    const errors = await errorsOf({ orderNumber: 2001 });

    expect(errors.some((error) => error.property === 'orderNumber')).toBe(true);
  });

  it('rejects a tracking number that is not a string', async () => {
    const errors = await errorsOf({ trackingNumber: ['TRK-6001'] });

    expect(errors.some((error) => error.property === 'trackingNumber')).toBe(
      true,
    );
  });
});

// Both dashboard reads take the report's shift filter, validated as there.
describe.each([
  ['DashboardProductsDto', DashboardProductsDto],
  ['ProductDailyBomsDto', ProductDailyBomsDto],
])('%s shift filter', (_name, dtoClass) => {
  const errorsOf = (body: Record<string, unknown>) =>
    strictErrorsOf(dtoClass, body);

  it('accepts shifts alongside the other filters', async () => {
    const errors = await errorsOf({
      approvalStatuses: ['pending'],
      shifts: [{ date: '1403/05/01', name: 'صبح' }],
    });

    expect(errors).toHaveLength(0);
  });

  it.each([
    [
      '401 shifts',
      Array.from({ length: 401 }, () => ({
        date: '1403/05/01',
        name: 'صبح',
      })),
    ],
    ['a date written with dashes', [{ date: '1403-05-01', name: 'صبح' }]],
    ['an entry that is a list', [[]]],
  ])('rejects %s', async (_case, shifts) => {
    const errors = await errorsOf({ shifts });

    expect(errors.map((error) => error.property)).toEqual(['shifts']);
  });
});
