import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { PROBLEM } from '../../../core/http/problem-details';
import { ProductChange } from '../../../core/products/classification-change';
import { ProductChangesDialog } from '../product-changes-dialog';

/** «مس» renamed «مسی»: a product's name and path change, its code stays, and it is in use. */
export const CHANGE: ProductChange = {
  id: 'network-1',
  fullName: 'کابل شبکه مس 0.52 Legrand',
  newFullName: 'کابل شبکه مسی 0.52 Legrand',
  fullCode: '01/01/01/01/01/01',
  newFullCode: '01/01/01/01/01/01',
  path: ['کابل شبکه', 'مس', '0.52', 'ساده', 'Legrand'],
  newPath: ['کابل شبکه', 'مسی', '0.52', 'ساده', 'Legrand'],
  inUse: true,
};

/** The 409 that asks for a confirmation, for a spec to `flush`. */
export const UNCONFIRMED = {
  type: PROBLEM.productClassificationChangeUnconfirmed,
  title: 'Product classification change unconfirmed',
  status: 409,
  products: [CHANGE],
};

/** Answers «تایید تغییر محصولات» and any other dialog, by component, as soon as it opens. */
export function answerDialogs(answers: ReadonlyMap<unknown, unknown>) {
  return vi
    .spyOn(TestBed.inject(MatDialog), 'open')
    .mockImplementation(
      (component: unknown) =>
        ({ afterClosed: () => of(answers.get(component)) }) as MatDialogRef<unknown, unknown>,
    );
}

export const answerProductChanges = (answer: boolean) =>
  answerDialogs(new Map([[ProductChangesDialog, answer]]));
