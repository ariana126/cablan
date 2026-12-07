import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { Observable, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppBomDashboardDailyBom } from '../../core/bom-dashboard/bom-dashboard-gateway';
import { DailyBomCard } from './daily-bom-card';
import { DailyBomDescriptionDialog } from './daily-bom-description-dialog';
import { DailyBomEditReasonDialog } from './daily-bom-edit-reason-dialog';
import { DailyBomRejectionDialog, DailyBomRejectionOutcome } from './daily-bom-rejection-dialog';

const pendingBom: AppBomDashboardDailyBom = {
  id: 'bom-2',
  standardBomId: 'standard-bom-1',
  orderNumber: 'ORD-5002',
  trackingNumber: 'TRK-6002',
  registeredAt: '2024-06-21T10:00:00.000Z',
  registeredBy: 'نیکروش',
  description: 'نوسان دستگاه شماره ۲',
  miCode: '1001',
  approvalStatus: 'pending',
  reviewedBy: null,
  managementNote: null,
  editHistory: [],
  lines: [
    {
      componentId: 'c1',
      componentName: 'مغزی',
      materialId: 'm1',
      materialName: 'مسی',
      actualWeight: 3,
      standardWeight: 2,
      difference: 1,
    },
    {
      componentId: 'c2',
      componentName: 'روکش',
      materialId: 'm2',
      materialName: 'آلومینیوم',
      actualWeight: 6,
      standardWeight: 8.5,
      difference: 2.5,
    },
  ],
};

const approvedBom: AppBomDashboardDailyBom = {
  ...pendingBom,
  approvalStatus: 'approved',
  reviewedBy: 'مصطفی',
};

const rejectedBom: AppBomDashboardDailyBom = {
  ...pendingBom,
  approvalStatus: 'rejected',
  reviewedBy: 'یاشار',
  managementNote: 'وزن مس خارج از محدوده است',
};

function setUp(bom: AppBomDashboardDailyBom, canApprove: boolean) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const snackBar = vi
    .spyOn(TestBed.inject(MatSnackBar), 'open')
    .mockReturnValue({} as MatSnackBarRef<TextOnlySnackBar>);
  // A dialog closes however a spec says: the description one with `true` once it saved, the
  // rejection one with its outcome, either with `undefined` on cancel.
  const dialogClosed = new Subject<boolean | DailyBomRejectionOutcome | undefined>();
  const dialog = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
    afterClosed: (): Observable<boolean | DailyBomRejectionOutcome | undefined> => dialogClosed,
  } as MatDialogRef<unknown>);

  const fixture = TestBed.createComponent(DailyBomCard);
  fixture.componentRef.setInput('bom', bom);
  fixture.componentRef.setInput('canApprove', canApprove);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  tick();

  return {
    fixture,
    changed,
    snackBar,
    dialog,
    dialogClosed,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

/** Lets a save's `await` chain finish, then renders what it left. */
async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

function tick(): void {
  TestBed.inject(ApplicationRef).tick();
}

function buttonNamed(root: HTMLElement, name: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
    (button) => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name,
  );
}

const text = (root: HTMLElement, selector: string) =>
  root.querySelector(selector)?.textContent?.trim();

const weightInput = (root: HTMLElement) =>
  root.querySelector<HTMLInputElement>('input[aria-label="وزن مواد اولیه مسی جز مغزی"]');

const lineTable = (root: HTMLElement) => root.querySelector('[aria-label="اجزا و مواد اولیه"]');

const lineHeaders = (root: HTMLElement) =>
  Array.from(lineTable(root)?.querySelectorAll('thead th') ?? []).map((th) =>
    th.textContent?.trim(),
  );

const lineRows = (root: HTMLElement) =>
  Array.from(lineTable(root)?.querySelectorAll('tbody tr') ?? []).map((row) =>
    Array.from(row.querySelectorAll<HTMLElement>('td')),
  );

/** A cell's text as a sighted reader sees it — the difference pill's spoken words left out. */
function visibleText(cell: HTMLElement): string | undefined {
  const copy = cell.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.visually-hidden').forEach((hidden) => hidden.remove());
  return copy.textContent?.trim();
}

/** Column positions in the lines table. */
const STANDARD = 2;
const DIFFERENCE = 4;

describe('DailyBomCard', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('heads the card with its order number, operator, approval status and reviewer', () => {
    const { root } = setUp(approvedBom, false);

    expect(text(root, '.analysis__order-number')).toBe('ORD-5002');
    expect(text(root, '.analysis__operator')).toBe('نیکروش');
    expect(text(root, '.analysis__approval-status')).toBe('تایید');
    expect(text(root, '.analysis__reviewed-by')).toBe('مصطفی');
  });

  it('shows the tracking number beside the order number, labelled «شماره ردیابی»', () => {
    const { root } = setUp(approvedBom, false);

    const tracking = root.querySelector('.analysis__tracking-number');
    expect(tracking?.textContent?.trim()).toBe('TRK-6002');
    expect(tracking?.closest('.kv')?.querySelector('.kv__label')?.textContent?.trim()).toBe(
      'شماره ردیابی',
    );
    const order = root.querySelector('.analysis__order-number')?.closest('.kv');
    expect(order?.nextElementSibling).toBe(tracking?.closest('.kv'));
  });

  it('labels the reviewer «تایید/رد کننده»', () => {
    const { root } = setUp(approvedBom, false);

    const reviewer = root.querySelector('.analysis__reviewed-by')?.closest('.kv');
    expect(reviewer?.querySelector('.kv__label')?.textContent?.trim()).toBe('تایید/رد کننده');
  });

  it('shows a pending daily BOM with a plain hyphen for its reviewer', () => {
    const { root } = setUp(pendingBom, false);

    expect(text(root, '.analysis__approval-status')).toBe('در انتظار تایید');
    expect(text(root, '.analysis__reviewed-by')).toBe('-');
  });

  it('shows a rejected daily BOM with whoever rejected it', () => {
    const { root } = setUp(rejectedBom, false);

    expect(text(root, '.analysis__approval-status')).toBe('عدم تایید');
    expect(text(root, '.analysis__reviewed-by')).toBe('یاشار');
  });

  it('shows a rejection’s reason prominently, under «دلیل عدم تایید»', () => {
    const { root } = setUp(rejectedBom, false);

    const note = root.querySelector('.analysis__management-note');
    expect(note?.textContent?.trim()).toBe('وزن مس خارج از محدوده است');
    expect(note?.closest('.analysis__rejection')).not.toBeNull();
    expect(note?.closest('.kv')?.querySelector('.kv__label')?.textContent?.trim()).toBe(
      'دلیل عدم تایید',
    );
  });

  it('shows an approval’s management note under its label, and no note while there is none', () => {
    const { root } = setUp({ ...approvedBom, managementNote: 'وزن مس اصلاح شد' }, false);

    const note = root.querySelector('.analysis__management-note');
    expect(note?.textContent?.trim()).toBe('وزن مس اصلاح شد');
    expect(note?.closest('.analysis__rejection')).toBeNull();
    expect(note?.closest('.kv')?.querySelector('.kv__label')?.textContent?.trim()).toBe(
      'توضیحات مدیریت',
    );

    TestBed.resetTestingModule();
    const pending = setUp(pendingBom, false);
    expect(pending.root.querySelector('.analysis__management-note')).toBeNull();
  });

  it('reads each line as standard | registered | difference, the difference worded', () => {
    const { root } = setUp(pendingBom, false);

    expect(lineHeaders(root)).toEqual([
      'نام جز',
      'نام مواد اولیه',
      'وزن استاندارد',
      'وزن ثبت‌شده',
      'اختلاف وزن',
    ]);
    expect(
      lineRows(root).map((cells) => cells.map((cell) => visibleText(cell)?.replace(/\s+/g, ' '))),
    ).toEqual([
      ['مغزی', 'مسی', '۲', '۳', '۱ بیشتر از استاندارد'],
      ['روکش', 'آلومینیوم', '۸٫۵', '۶', '۲٫۵ کمتر از استاندارد'],
    ]);
  });

  it('keeps the edit column after the registered weight for a role that may approve', () => {
    const { root } = setUp(pendingBom, true);

    expect(lineHeaders(root)).toEqual([
      'نام جز',
      'نام مواد اولیه',
      'وزن استاندارد',
      'وزن ثبت‌شده',
      'اختلاف وزن',
      'ویرایش',
    ]);
  });

  it('words the difference above or below its standard in a neutral pill — never pass/fail colour', () => {
    const { root } = setUp(pendingBom, false);

    const [above, below] = lineRows(root).map((cells) => cells[DIFFERENCE]!);
    expect(above!.querySelector('.weight-difference--neutral')).not.toBeNull();
    expect(above!.querySelector('.weight-difference--above')).toBeNull();
    expect(above!.querySelector('.weight-difference__words')?.textContent?.trim()).toBe(
      'بیشتر از استاندارد',
    );
    expect(below!.querySelector('.weight-difference--below')).toBeNull();
    expect(below!.querySelector('.weight-difference__words')?.textContent?.trim()).toBe(
      'کمتر از استاندارد',
    );
  });

  it('leaves the difference cell empty for a line on its standard', () => {
    const { root } = setUp(
      {
        ...pendingBom,
        lines: [{ ...pendingBom.lines[0]!, actualWeight: 2, standardWeight: 2, difference: 0 }],
      },
      false,
    );

    const [cells] = lineRows(root);
    expect(cells![STANDARD]!.textContent?.trim()).toBe('۲');
    expect(cells![DIFFERENCE]!.textContent?.trim()).toBe('');
    expect(cells![DIFFERENCE]!.querySelector('app-weight-difference')).toBeNull();
  });

  describe('an unmeasured line (issue #136)', () => {
    const withUnmeasured: AppBomDashboardDailyBom = {
      ...pendingBom,
      lines: [
        { ...pendingBom.lines[0]!, actualWeight: null, difference: null },
        pendingBom.lines[1]!,
      ],
    };

    it('reads «ثبت نشده» for its registered weight, with no difference pill', () => {
      const { root } = setUp(withUnmeasured, false);

      const [cells] = lineRows(root);
      expect(cells![STANDARD]!.textContent?.trim()).toBe('۲');
      expect(cells![STANDARD + 1]!.textContent?.trim()).toBe('ثبت نشده');
      expect(cells![DIFFERENCE]!.textContent?.trim()).toBe('');
      expect(cells![DIFFERENCE]!.querySelector('app-weight-difference')).toBeNull();
    });

    it('opens its weight for editing empty', async () => {
      const { root, fixture } = setUp(withUnmeasured, true);

      buttonNamed(root, 'ویرایش وزن مواد اولیه مسی جز مغزی')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(weightInput(root)?.value).toBe('');
    });
  });

  it('offers neither approval nor weight edits to a role that may not approve', () => {
    const { root } = setUp(pendingBom, false);

    expect(buttonNamed(root, 'تایید')).toBeUndefined();
    expect(buttonNamed(root, 'عدم تایید')).toBeUndefined();
    expect(buttonNamed(root, 'ویرایش وزن مواد اولیه مسی جز مغزی')).toBeUndefined();
  });

  it('offers «تایید» and «عدم تایید» on a pending daily BOM', () => {
    const { root } = setUp(pendingBom, true);

    expect(buttonNamed(root, 'تایید')?.type).toBe('button');
    expect(buttonNamed(root, 'عدم تایید')?.type).toBe('button');
    expect(buttonNamed(root, 'لغو تایید')).toBeUndefined();
  });

  it.each([
    ['approved', approvedBom],
    ['rejected', rejectedBom],
  ] as const)(
    'offers no review on an %s daily BOM — only an edit sends it back',
    (_status, bom) => {
      const { root } = setUp(bom, true);

      expect(buttonNamed(root, 'تایید')).toBeUndefined();
      expect(buttonNamed(root, 'عدم تایید')).toBeUndefined();
      expect(buttonNamed(root, 'لغو تایید')).toBeUndefined();
      expect(buttonNamed(root, 'ویرایش وزن مواد اولیه مسی جز مغزی')).toBeDefined();
    },
  );

  it('approves, holds the button while the request is out, and asks for the list to be re-read', () => {
    const { root, httpMock, changed } = setUp(pendingBom, true);

    buttonNamed(root, 'تایید')?.dispatchEvent(new Event('click'));
    tick();
    expect(buttonNamed(root, 'تایید')?.disabled).toBe(true);

    const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/bom-2/approval' });
    expect(changed).not.toHaveBeenCalled();
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(changed).toHaveBeenCalledExactlyOnceWith({
      orderNumber: 'ORD-5002',
      trackingNumber: 'TRK-6002',
      kind: 'approved',
    });
  });

  it.each([
    [403, { title: 'Forbidden' }, 'شما اجازهٔ تایید آنالیز روزانه را ندارید.'],
    [500, { title: 'Server Error' }, 'تایید آنالیز روزانه انجام نشد.'],
  ])(
    'says so when the approval answers %i, and lets the visitor try again',
    (status, body, message) => {
      const { root, httpMock, changed, snackBar } = setUp(pendingBom, true);

      buttonNamed(root, 'تایید')?.dispatchEvent(new Event('click'));
      httpMock
        .expectOne({ method: 'POST', url: '/api/boms/bom-2/approval' })
        .flush(body, { status, statusText: 'Failed' });
      tick();

      expect(changed).not.toHaveBeenCalled();
      expect(snackBar).toHaveBeenCalledWith(message, 'باشه', expect.anything());
      expect(buttonNamed(root, 'تایید')?.disabled).toBe(false);
    },
  );

  it('says the daily BOM was already reviewed, and re-reads the list to show by whom', () => {
    const { root, httpMock, changed, snackBar } = setUp(pendingBom, true);

    buttonNamed(root, 'تایید')?.dispatchEvent(new Event('click'));
    httpMock.expectOne({ method: 'POST', url: '/api/boms/bom-2/approval' }).flush(
      {
        type: 'https://my-api-doc.dev/problems/bom-already-reviewed',
        title: 'BOM Already Reviewed',
        status: 409,
      },
      { status: 409, statusText: 'Conflict' },
    );

    expect(snackBar).toHaveBeenCalledWith(
      'این آنالیز روزانه پیش‌تر بررسی شده است؛ برای بررسی دوباره ابتدا آن را ویرایش کنید.',
      'باشه',
      expect.anything(),
    );
    expect(changed).toHaveBeenCalledOnce();
  });

  describe('rejecting', () => {
    it('opens the rejection dialog on the daily BOM, named by its order number', () => {
      const { root, dialog } = setUp(pendingBom, true);

      buttonNamed(root, 'عدم تایید')?.dispatchEvent(new Event('click'));

      expect(dialog).toHaveBeenCalledWith(
        DailyBomRejectionDialog,
        expect.objectContaining({ data: { bomId: 'bom-2', orderNumber: 'ORD-5002' } }),
      );
    });

    it('asks for the list to be re-read once the dialog rejected it', () => {
      const { root, changed, snackBar, dialogClosed } = setUp(pendingBom, true);
      buttonNamed(root, 'عدم تایید')?.dispatchEvent(new Event('click'));

      dialogClosed.next('rejected');

      expect(changed).toHaveBeenCalledExactlyOnceWith({
        orderNumber: 'ORD-5002',
        trackingNumber: 'TRK-6002',
        kind: 'rejected',
      });
      expect(snackBar).not.toHaveBeenCalled();
    });

    it('says the daily BOM was already reviewed, and re-reads the list to show by whom', () => {
      const { root, changed, snackBar, dialogClosed } = setUp(pendingBom, true);
      buttonNamed(root, 'عدم تایید')?.dispatchEvent(new Event('click'));

      dialogClosed.next('already-reviewed');

      expect(snackBar).toHaveBeenCalledWith(
        'این آنالیز روزانه پیش‌تر بررسی شده است؛ برای بررسی دوباره ابتدا آن را ویرایش کنید.',
        'باشه',
        expect.anything(),
      );
      // The card already said what happened; the page adds nothing.
      expect(changed).toHaveBeenCalledExactlyOnceWith(undefined);
    });

    it('asks for nothing when the dialog was cancelled', () => {
      const { root, changed, dialogClosed } = setUp(pendingBom, true);
      buttonNamed(root, 'عدم تایید')?.dispatchEvent(new Event('click'));

      dialogClosed.next(undefined);

      expect(changed).not.toHaveBeenCalled();
    });
  });

  it("opens a line's weight for editing, filled with its current weight", async () => {
    const { root, fixture } = setUp(pendingBom, true);
    expect(weightInput(root)).toBeNull();

    buttonNamed(root, 'ویرایش وزن مواد اولیه مسی جز مغزی')?.dispatchEvent(new Event('click'));
    await fixture.whenStable();

    expect(weightInput(root)?.value).toBe('3');
    expect(buttonNamed(root, 'ذخیره')).toBeDefined();
  });

  /** Opens the line's editor, optionally types `weight`, and presses «ذخیره». */
  async function saveWeight(
    root: HTMLElement,
    fixture: { whenStable(): Promise<unknown> },
    weight?: string,
  ): Promise<void> {
    buttonNamed(root, 'ویرایش وزن مواد اولیه مسی جز مغزی')?.dispatchEvent(new Event('click'));
    await fixture.whenStable();
    if (weight !== undefined) {
      const input = weightInput(root)!;
      input.value = weight;
      input.dispatchEvent(new Event('input'));
    }
    root.querySelector('form')?.dispatchEvent(new Event('submit'));
    await settle(fixture);
  }

  it('asks why before saving: «ذخیره» opens the reason dialog on the whole composition with the one weight changed', async () => {
    const { root, fixture, dialog, httpMock, changed } = setUp(pendingBom, true);

    await saveWeight(root, fixture, '2');

    expect(dialog).toHaveBeenCalledWith(DailyBomEditReasonDialog, {
      data: {
        bomId: 'bom-2',
        orderNumber: 'ORD-5002',
        changes: {
          miCode: '1001',
          components: [
            { componentId: 'c1', materials: [{ materialId: 'm1', weight: 2 }] },
            { componentId: 'c2', materials: [{ materialId: 'm2', weight: 6 }] },
          ],
        },
      },
    });
    // The dialog sends the edit, not the card.
    httpMock.expectNone({ method: 'PATCH', url: '/api/boms/bom-2' });
    expect(weightInput(root)).not.toBeNull();
    expect(changed).not.toHaveBeenCalled();
  });

  it('closes the input and asks for the list to be re-read once the reason dialog saved', async () => {
    const { root, fixture, dialogClosed, changed } = setUp(pendingBom, true);
    await saveWeight(root, fixture, '2');

    dialogClosed.next(true);
    await fixture.whenStable();

    expect(weightInput(root)).toBeNull();
    expect(changed).toHaveBeenCalledExactlyOnceWith({
      orderNumber: 'ORD-5002',
      trackingNumber: 'TRK-6002',
      kind: 'weight-edited',
    });
  });

  it('keeps the input open, unsaved, when the reason dialog is cancelled', async () => {
    const { root, fixture, dialogClosed, changed } = setUp(pendingBom, true);
    await saveWeight(root, fixture, '2');

    dialogClosed.next(undefined);
    await fixture.whenStable();

    expect(weightInput(root)?.value).toBe('2');
    expect(changed).not.toHaveBeenCalled();
  });

  it('refuses a weight that is not a positive number, without asking why', async () => {
    const { root, fixture, dialog } = setUp(pendingBom, true);
    buttonNamed(root, 'ویرایش وزن مواد اولیه مسی جز مغزی')?.dispatchEvent(new Event('click'));
    await fixture.whenStable();

    const input = weightInput(root)!;
    input.value = '0';
    input.dispatchEvent(new Event('input'));
    root.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(root.querySelector('mat-error')?.textContent?.trim()).toBe(
      'وزن مواد اولیه را به صورت عدد مثبت وارد کنید.',
    );
    expect(dialog).not.toHaveBeenCalled();
  });

  it('closes the input without saving on «انصراف»', async () => {
    const { root, fixture } = setUp(pendingBom, true);
    buttonNamed(root, 'ویرایش وزن مواد اولیه مسی جز مغزی')?.dispatchEvent(new Event('click'));
    await fixture.whenStable();

    buttonNamed(root, 'انصراف')?.dispatchEvent(new Event('click'));
    await fixture.whenStable();

    expect(weightInput(root)).toBeNull();
  });

  it("puts focus back on the line's pencil once the re-read daily BOM arrives", async () => {
    const { root, fixture, dialogClosed } = setUp(pendingBom, true);
    await saveWeight(root, fixture);
    dialogClosed.next(true);
    await settle(fixture);
    (document.activeElement as HTMLElement | null)?.blur();

    // The page's re-read hands the card a new object, and the table renders its rows afresh.
    fixture.componentRef.setInput('bom', {
      ...pendingBom,
      lines: pendingBom.lines.map((line) => ({ ...line })),
    });
    await fixture.whenStable();

    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'ویرایش وزن مواد اولیه مسی جز مغزی',
    );
  });

  it("shows the corrected line's new difference once the re-read daily BOM arrives", async () => {
    const { root, fixture, dialogClosed } = setUp(pendingBom, true);
    await saveWeight(root, fixture, '1.5');
    dialogClosed.next(true);
    await settle(fixture);

    // The API re-computes the difference: 1.5 against a standard of 2 is now 0.5 below it.
    fixture.componentRef.setInput('bom', {
      ...pendingBom,
      lines: [
        { ...pendingBom.lines[0]!, actualWeight: 1.5, difference: 0.5 },
        pendingBom.lines[1]!,
      ],
    });
    await fixture.whenStable();

    const [corrected] = lineRows(root);
    expect(visibleText(corrected![DIFFERENCE]!)?.replace(/\s+/g, ' ')).toBe(
      '۰٫۵ کمتر از استاندارد',
    );
    expect(visibleText(corrected![3]!)).toBe('۱٫۵');
  });

  it('moves focus to the card header once the approval has been re-read and its buttons are gone', async () => {
    const { root, fixture, httpMock } = setUp(pendingBom, true);
    buttonNamed(root, 'تایید')?.dispatchEvent(new Event('click'));
    httpMock
      .expectOne({ method: 'POST', url: '/api/boms/bom-2/approval' })
      .flush(null, { status: 204, statusText: 'No Content' });

    fixture.componentRef.setInput('bom', approvedBom);
    await fixture.whenStable();

    expect(document.activeElement?.tagName.toLowerCase()).toBe('mat-expansion-panel-header');
    expect(root.contains(document.activeElement)).toBe(true);
  });

  it('moves focus to the card header once a rejection has been re-read', async () => {
    const { root, fixture, dialogClosed } = setUp(pendingBom, true);
    buttonNamed(root, 'عدم تایید')?.dispatchEvent(new Event('click'));
    dialogClosed.next('rejected');

    fixture.componentRef.setInput('bom', rejectedBom);
    await fixture.whenStable();

    expect(document.activeElement?.tagName.toLowerCase()).toBe('mat-expansion-panel-header');
  });

  it.each(['تایید', 'عدم تایید'])(
    "names the review button exactly «%s» and describes it by the card's order number",
    (name) => {
      const { root } = setUp(pendingBom, true);

      const button = buttonNamed(root, name);
      expect(button?.getAttribute('aria-label')).toBeNull();
      expect(button?.textContent?.trim()).toBe(name);
      const describedBy = button?.getAttribute('aria-describedby') ?? '';
      const description = describedBy
        .split(' ')
        .map((id) => root.querySelector(`[id="${id}"]`)?.textContent?.trim())
        .join(' ');
      expect(description).toContain('ORD-5002');
    },
  );

  describe('the description', () => {
    const DESCRIPTION_PENCIL = 'ویرایش توضیحات';

    it('shows the description, or a dash when there is none', () => {
      const { root } = setUp(pendingBom, false);
      expect(text(root, '.analysis__description')).toBe('نوسان دستگاه شماره ۲');

      TestBed.resetTestingModule();
      const empty = setUp({ ...pendingBom, description: '' }, false);
      expect(text(empty.root, '.analysis__description')).toBe('—');
    });

    it('offers no description pencil to a role that may not approve', () => {
      const { root } = setUp(pendingBom, false);

      expect(buttonNamed(root, DESCRIPTION_PENCIL)).toBeUndefined();
    });

    it("offers a description pencil, described by the card's order number, to a role that may approve", () => {
      const { root } = setUp(pendingBom, true);

      const pencil = buttonNamed(root, DESCRIPTION_PENCIL);
      expect(pencil?.type).toBe('button');
      const describedBy = pencil?.getAttribute('aria-describedby') ?? '';
      expect(root.querySelector(`[id="${describedBy}"]`)?.textContent?.trim()).toBe('ORD-5002');
    });

    it('opens the description dialog on the daily BOM and its current description', () => {
      const { root, dialog } = setUp(pendingBom, true);

      buttonNamed(root, DESCRIPTION_PENCIL)?.dispatchEvent(new Event('click'));

      expect(dialog).toHaveBeenCalledWith(
        DailyBomDescriptionDialog,
        expect.objectContaining({
          data: { bomId: 'bom-2', description: 'نوسان دستگاه شماره ۲' },
        }),
      );
    });

    it('asks for the list to be re-read once the dialog saved', () => {
      const { root, changed, dialogClosed } = setUp(pendingBom, true);
      buttonNamed(root, DESCRIPTION_PENCIL)?.dispatchEvent(new Event('click'));

      dialogClosed.next(true);

      expect(changed).toHaveBeenCalledOnce();
    });

    it('asks for nothing when the dialog was cancelled', () => {
      const { root, changed, dialogClosed } = setUp(pendingBom, true);
      buttonNamed(root, DESCRIPTION_PENCIL)?.dispatchEvent(new Event('click'));

      dialogClosed.next(undefined);

      expect(changed).not.toHaveBeenCalled();
    });

    it('puts focus back on the description pencil once the re-read daily BOM arrives', async () => {
      const { root, fixture, dialogClosed } = setUp(pendingBom, true);
      buttonNamed(root, DESCRIPTION_PENCIL)?.dispatchEvent(new Event('click'));
      dialogClosed.next(true);
      (document.activeElement as HTMLElement | null)?.blur();

      fixture.componentRef.setInput('bom', { ...pendingBom, description: 'دستگاه تنظیم شد' });
      await fixture.whenStable();

      expect(document.activeElement?.getAttribute('aria-label')).toBe(DESCRIPTION_PENCIL);
    });
  });

  describe('the edit details', () => {
    const HEADING =
      'کاربر نیکروش در 1403/06/15 ساعت 10:00 به علت خطای ترازو تغییرات زیر را انجام داد';
    const CHANGE = 'وزن جز مغزی مواد اولیه مسی از 3 به 2 تغییر کرد';
    const editedBom: AppBomDashboardDailyBom = {
      ...pendingBom,
      editHistory: [
        {
          editedBy: 'نیکروش',
          editedAt: '2024-09-05T06:30:00.000Z',
          reason: 'خطای ترازو',
          heading: HEADING,
          changes: [CHANGE],
        },
      ],
    };

    it('lists every line under a «جزئیات ویرایش» heading that names the list', () => {
      const { root } = setUp(editedBom, false);

      const list = root.querySelector('ul');
      const labelledBy = list?.getAttribute('aria-labelledby') ?? '';
      expect(root.querySelector(`[id="${labelledBy}"]`)?.textContent?.trim()).toBe('جزئیات ویرایش');
      const items = Array.from(list?.querySelectorAll('li') ?? []).map((li) =>
        li.textContent?.trim(),
      );
      expect(items).toEqual([HEADING, CHANGE]);
    });

    it('gives each card its own heading id', () => {
      const { root } = setUp(editedBom, false);
      const first = root.querySelector('ul')?.getAttribute('aria-labelledby');
      TestBed.resetTestingModule();
      const other = setUp(editedBom, false);

      expect(other.root.querySelector('ul')?.getAttribute('aria-labelledby')).not.toBe(first);
    });

    it('shows no edit details for a daily BOM never corrected', () => {
      const { root } = setUp(pendingBom, false);

      expect(root.textContent).not.toContain('جزئیات ویرایش');
      expect(root.querySelector('ul')).toBeNull();
    });
  });
});
