import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { PROBLEM } from '../http/problem-details';
import { unconfirmedChanges } from './classification-change';

const CHANGE = {
  id: 'p1',
  fullName: 'کابل شبکه مس 0.52',
  newFullName: 'کابل شبکه مسی 0.52',
  fullCode: '01/01/02/01',
  newFullCode: '01/01/02/01',
  path: ['کابل شبکه', 'مس', '0.52'],
  newPath: ['کابل شبکه', 'مسی', '0.52'],
  inUse: false,
};

const refusal = (type: string, products: unknown) =>
  new HttpErrorResponse({ status: 409, error: { type, products } });

describe('unconfirmedChanges', () => {
  it('reads the products a change not confirmed yet would alter', () => {
    expect(
      unconfirmedChanges(refusal(PROBLEM.productClassificationChangeUnconfirmed, [CHANGE])),
    ).toEqual([CHANGE]);
  });

  it('keeps a product whose new facts are missing as unchanged', () => {
    expect(
      unconfirmedChanges(
        refusal(PROBLEM.productClassificationChangeUnconfirmed, [{ id: 'p1', fullName: 'کابل' }]),
      ),
    ).toEqual([
      {
        id: 'p1',
        fullName: 'کابل',
        newFullName: 'کابل',
        fullCode: '',
        newFullCode: '',
        path: [],
        newPath: [],
        inUse: false,
      },
    ]);
  });

  it('answers nothing for any other error', () => {
    expect(unconfirmedChanges(refusal(PROBLEM.productFullNamesClash, ['الف']))).toBeUndefined();
    expect(unconfirmedChanges(new Error('boom'))).toBeUndefined();
  });
});
