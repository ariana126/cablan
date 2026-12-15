import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { ClassificationConfirmation } from './classification-confirmation';
import { ProductChangesDialog } from './product-changes-dialog';
import { CHANGE, UNCONFIRMED } from './testing/unconfirmed-change';

const refusal = (error: unknown) => throwError(() => new HttpErrorResponse({ status: 409, error }));

function setUp(answer?: boolean) {
  const open = vi
    .spyOn(TestBed.inject(MatDialog), 'open')
    .mockReturnValue({ afterClosed: () => of(answer) } as MatDialogRef<unknown>);
  return { open, confirmation: TestBed.inject(ClassificationConfirmation) };
}

describe('ClassificationConfirmation', () => {
  it('asks nothing when the change alters no product', async () => {
    const { open, confirmation } = setUp();

    expect(await confirmation.save(() => of('id'))).toEqual({ saved: true, answer: 'id' });
    expect(open).not.toHaveBeenCalled();
  });

  it('shows the products altered, and sends the change again once confirmed', async () => {
    const { open, confirmation } = setUp(true);
    const send = vi.fn((confirmed: boolean) => (confirmed ? of('id') : refusal(UNCONFIRMED)));

    expect(await confirmation.save(send)).toEqual({ saved: true, answer: 'id' });
    expect(open).toHaveBeenCalledWith(ProductChangesDialog, { data: { changes: [CHANGE] } });
    expect(send.mock.calls).toEqual([[false], [true]]);
  });

  it('sends nothing more when declined', async () => {
    const { confirmation } = setUp(false);
    const send = vi.fn(() => refusal(UNCONFIRMED));

    expect(await confirmation.save(send)).toEqual({ saved: false });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('throws any other refusal, before the confirmation or after it', async () => {
    const { open, confirmation } = setUp(true);
    const clash = { type: PROBLEM.productFullNamesClash, products: [] };

    await expect(confirmation.save(() => refusal(clash))).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(open).not.toHaveBeenCalled();
    await expect(
      confirmation.save((confirmed) => refusal(confirmed ? clash : UNCONFIRMED)),
    ).rejects.toMatchObject({ error: clash });
  });
});
