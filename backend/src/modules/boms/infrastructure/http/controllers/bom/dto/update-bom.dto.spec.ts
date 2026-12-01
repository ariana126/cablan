import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';

import { UpdateBomDto } from './update-bom.dto';

function validationErrors(
  body: Record<string, unknown>,
): Promise<ValidationError[]> {
  return validate(plainToInstance(UpdateBomDto, body));
}

function withWeight(weight: unknown): Promise<ValidationError[]> {
  return validationErrors({
    standardBomMiCode: '1001',
    components: [
      { componentId: 'c', materials: [{ materialId: 'm', weight }] },
    ],
  });
}

describe('UpdateBomDto', () => {
  // A cleared text input reports an empty value as `null` on the wire — a
  // legitimate "clear this field" gesture for `description`, but not for
  // `orderNumber`/`trackingNumber`, which `registring-bom.feature`'s own
  // "پاک کردن شماره سفارش/ردیابی" scenarios reject outright.
  it('rejects an order number explicitly cleared to null', async () => {
    const errors = await validationErrors({ orderNumber: null });

    expect(errors.some((error) => error.property === 'orderNumber')).toBe(true);
  });

  it('rejects a tracking number explicitly cleared to null', async () => {
    const errors = await validationErrors({ trackingNumber: null });

    expect(errors.some((error) => error.property === 'trackingNumber')).toBe(
      true,
    );
  });

  it('leaves the order number unchanged when the field is omitted entirely', async () => {
    const errors = await validationErrors({ trackingNumber: 'TN-0000' });

    expect(errors).toHaveLength(0);
  });

  it('accepts a well-formed order number and tracking number', async () => {
    const errors = await validationErrors({
      orderNumber: 'SO-9999',
      trackingNumber: 'TN-0000',
    });

    expect(errors).toHaveLength(0);
  });

  it('rejects an empty order number', async () => {
    const errors = await validationErrors({ orderNumber: '' });

    expect(errors.some((error) => error.property === 'orderNumber')).toBe(true);
  });

  it('accepts description cleared to an empty string', async () => {
    const errors = await validationErrors({ description: '' });

    expect(errors).toHaveLength(0);
  });

  it('rejects components given without a standardBomMiCode to reclone from', async () => {
    const errors = await validationErrors({
      components: [{ componentId: 'component-1', materials: [] }],
    });

    expect(errors.some((error) => error.property === 'standardBomMiCode')).toBe(
      true,
    );
  });

  it('accepts components given alongside a standardBomMiCode', async () => {
    const errors = await validationErrors({
      standardBomMiCode: '0001',
      components: [
        {
          componentId: 'component-1',
          materials: [{ materialId: 'material-1', weight: 150 }],
        },
      ],
    });

    expect(errors).toHaveLength(0);
  });

  // Only type-checked, like a rejection's reason: a missing or blank reason
  // must reach the domain, which refuses it as `edit-reason-required` only
  // when the edit changes something.
  it.each([[''], [' '.repeat(3)], ['خطای ترازو']])(
    'accepts any text as the edit reason (%p)',
    async (editReason) => {
      const errors = await validationErrors({ editReason });

      expect(errors).toHaveLength(0);
    },
  );

  it('rejects an edit reason that is not text', async () => {
    const errors = await validationErrors({ editReason: 3 });

    expect(errors.some((error) => error.property === 'editReason')).toBe(true);
  });

  it.each([['dailyBoms'], ['dashboard']])(
    'accepts %p as where the edit was made',
    async (editSource) => {
      const errors = await validationErrors({ editSource });

      expect(errors).toHaveLength(0);
    },
  );

  it('rejects an edit source other than the daily BOMs page or the dashboard', async () => {
    const errors = await validationErrors({ editSource: 'preview' });

    expect(errors.some((error) => error.property === 'editSource')).toBe(true);
  });

  // Issue #136: a line stored unmeasured is sent back with `weight: null`;
  // whether it may stay so is the daily BOM's to decide.
  describe('a material line’s weight', () => {
    it('may be null', async () => {
      expect(await withWeight(null)).toHaveLength(0);
    });

    it.each([
      ['missing', undefined],
      ['zero', 0],
      ['negative', -1],
      ['text', '5'],
    ])('is refused when %s', async (_label, weight) => {
      expect(await withWeight(weight)).not.toHaveLength(0);
    });
  });

  // Issue #143: optional, but a sample length that is sent must be one.
  it('leaves the sample length unchanged when the field is omitted', async () => {
    expect(await validationErrors({ trackingNumber: 'TN-0000' })).toEqual([]);
  });

  it('accepts a whole number of centimetres', async () => {
    expect(await validationErrors({ sampleLength: 25 })).toEqual([]);
  });

  it.each([[null], [''], [0], [-10], [25.5]])(
    'rejects a sample length of %p',
    async (sampleLength) => {
      const errors = await validationErrors({ sampleLength });

      expect(errors.map((error) => error.property)).toEqual(['sampleLength']);
    },
  );
});
