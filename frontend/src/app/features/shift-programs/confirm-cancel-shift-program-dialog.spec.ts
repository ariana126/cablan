import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { ConfirmCancelShiftProgramDialog } from './confirm-cancel-shift-program-dialog';
import { ShiftDialogDriver } from './testing/shift-dialog';
import { REPAIRS } from './testing/shift-fixtures';

async function render() {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: { program: REPAIRS } },
    ],
  });
  const fixture = TestBed.createComponent(ConfirmCancelShiftProgramDialog);
  await fixture.whenStable();
  return { dialog: new ShiftDialogDriver(fixture), close };
}

describe('ConfirmCancelShiftProgramDialog', () => {
  let dialog: ShiftDialogDriver;
  afterEach(() => dialog.httpMock.verify());

  it('names the program, cancels it on «لغو برنامه» and closes', async () => {
    const rendered = await render();
    dialog = rendered.dialog;
    expect(dialog.root.textContent).toContain('«برنامه تعمیرات سالانه»');

    dialog.buttons('لغو برنامه')[0].click();
    await dialog.answer('DELETE', '/api/shift-programs/repairs');

    expect(rendered.close).toHaveBeenCalledWith(true);
  });

  it('stays open and says why when the program has started meanwhile', async () => {
    const rendered = await render();
    dialog = rendered.dialog;

    dialog.buttons('لغو برنامه')[0].click();
    await dialog.answer('DELETE', '/api/shift-programs/repairs', 409, {
      type: PROBLEM.shiftProgramAlreadyStarted,
    });

    expect(dialog.alert()).toBe('برنامه ای که شروع شده قابل ویرایش یا لغو نیست.');
    expect(rendered.close).not.toHaveBeenCalled();
  });

  it('cancels nothing on «انصراف»', async () => {
    const rendered = await render();
    dialog = rendered.dialog;

    dialog.buttons('انصراف')[0].click();

    expect(rendered.close).toHaveBeenCalledWith(false);
  });
});
