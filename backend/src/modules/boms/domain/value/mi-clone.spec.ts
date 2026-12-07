import { Identity } from '@framework/domain';

import { MiClone } from './mi-clone';

const mi = Identity.fromString('mi-1');
const clone = (productName: string) =>
  MiClone.of({
    manufacturingInstructionId: mi,
    miCode: 'MI-100',
    productName,
    productCode: 'P-1',
    standardLength: 305,
  });

describe('MiClone', () => {
  it('is equal to a clone copying the same particulars', () => {
    expect(clone('کابل').equals(clone('کابل'))).toBe(true);
  });

  it('is of the same MI as a clone copying it since its product was renamed, though not equal to it', () => {
    expect([
      clone('کابل').isOfTheSameMiAs(clone('کابل NYY')),
      clone('کابل').equals(clone('کابل NYY')),
    ]).toEqual([true, false]);
  });
});
