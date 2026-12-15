import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';

import {
  CONFLICT,
  recordHasDependentsBody,
} from '../../core/http/testing/record-has-dependents-problem';
import { DeleteDialog, DeleteDialogData } from './delete-dialog';
import { render, squeeze } from './testing/render';

async function setUp(remove: DeleteDialogData['remove']) {
  const rendered = render(DeleteDialog, {
    dialogData: { action: 'حذف ویژگی', message: 'ویژگی «مارک» حذف می‌شود.', remove },
  });
  await rendered.fixture.whenStable();
  return rendered;
}

describe('DeleteDialog', () => {
  it('says what is removed, and closes with true once it is', async () => {
    const { root, press, close } = await setUp(() => of(undefined));

    expect(squeeze(root.textContent)).toContain('ویژگی «مارک» حذف می‌شود.');
    await press('حذف ویژگی');

    expect(close).toHaveBeenCalledWith(true);
  });

  it('stays open and names what uses the record', async () => {
    const error = new HttpErrorResponse({
      ...CONFLICT,
      error: recordHasDependentsBody(
        [{ kind: 'product-family', count: 1, names: ['کابل شبکه'] }],
        'ProductAttribute',
      ),
    });
    const { press, close, alert, fixture } = await setUp(() => throwError(() => error));

    await press('حذف ویژگی');
    await fixture.whenStable();

    expect(alert()).toContain('امکان حذف این اطلاعات وجود ندارد');
    expect(alert()).toContain('کابل شبکه');
    expect(close).not.toHaveBeenCalled();
  });
});
