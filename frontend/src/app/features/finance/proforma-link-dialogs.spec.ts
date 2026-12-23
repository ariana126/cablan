import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSelectHarness } from '@angular/material/select/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AppLinkCandidate,
  AppLinkKind,
  AppProformaDetail,
  AppProformaLink,
} from '../../core/finance/proformas-gateway';
import { ProformaLinkDialog } from './proforma-link-dialog';
import { ProformaUnlinkDialog } from './proforma-unlink-dialog';
import { AWAITING_PROFORMA } from './testing/proforma-detail';
import { CANDIDATE } from './testing/proforma-link';

const CANDIDATES_URL = '/api/finance/proformas/r1/link-candidates';
const LINK_URL = '/api/finance/proformas/r1/link';
const NEW_PROFORMA: AppProformaDetail = {
  ...AWAITING_PROFORMA,
  number: '1405100501',
  version: 2,
  canLink: true,
};
const NOT_IN_PLAN = 'تا تأیید پیش‌فاکتور جدید و ثبت شرایط آن، مبلغی از این توافق در تراز نمی‌آید.';

const VOID_ONE: AppLinkCandidate = {
  ...CANDIDATE,
  reference: 'r3',
  number: '1405091801',
  status: 'void',
  replacement: { endsAs: null, ending: null, refusal: 'already-replaced' },
  addOn: { refusal: 'void' },
};

/** Settles a macrotask after an answer; `tick`, as a read in flight would hold `whenStable()`. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.inject(ApplicationRef).tick();
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.inject(ApplicationRef).tick();
}

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

const answered = (type: string) => ({
  type: `https://my-api-doc.dev/problems/${type}`,
  title: type,
  status: 409,
});
const CONFLICT = { status: 409, statusText: 'Conflict' };
const NO_CONTENT = { status: 204, statusText: 'No Content' };

function setUp(component: typeof ProformaLinkDialog | typeof ProformaUnlinkDialog, data: object) {
  const close = vi.fn();
  const changed = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MAT_DIALOG_DATA, useValue: { ...data, changed } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent<ProformaLinkDialog | ProformaUnlinkDialog>(component);
  TestBed.inject(ApplicationRef).tick();
  const root = fixture.nativeElement as HTMLElement;
  const submitButton = () =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => text(button) === 'ثبت',
    )!;
  return {
    fixture,
    root,
    close,
    changed,
    httpMock: TestBed.inject(HttpTestingController),
    submitButton,
    alert: () => text(root.querySelector('[role="alert"]')),
    errors: () => [...root.querySelectorAll('mat-error')].map(text),
    async submit() {
      submitButton().click();
      await settle();
    },
    async giveReason(reason: string) {
      const field = root.querySelector('textarea')!;
      field.value = reason;
      field.dispatchEvent(new Event('input'));
      await settle();
    },
  };
}

async function opened(
  kind: AppLinkKind = 'replacement',
  items: readonly AppLinkCandidate[] = [CANDIDATE, VOID_ONE],
  proforma: AppProformaDetail = NEW_PROFORMA,
) {
  const dialog = setUp(ProformaLinkDialog, { proforma, kind });
  dialog.httpMock.expectOne({ method: 'GET', url: CANDIDATES_URL }).flush({ items });
  await settle();
  const select = await TestbedHarnessEnvironment.loader(dialog.fixture).getHarnessOrNull(
    MatSelectHarness,
  );
  return {
    ...dialog,
    async options() {
      await select!.open();
      return Promise.all(
        (await select!.getOptions()).map(async (option) => ({
          text: (await option.getText()).replace(/\s+/g, ' ').trim(),
          disabled: await option.isDisabled(),
        })),
      );
    },
    async choose(number: string) {
      await select!.open();
      await select!.clickOptions({ text: new RegExp(`^\\s*${number}`) });
      await settle();
    },
    chosen: () => select!.getValueText(),
  };
}

describe('ProformaLinkDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is titled as its button, its select and reason named, while the candidates load', async () => {
    const dialog = setUp(ProformaLinkDialog, { proforma: NEW_PROFORMA, kind: 'replacement' });
    expect(text(dialog.root.querySelector('h2'))).toBe('ثبت جایگزینی');
    expect(dialog.root.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(dialog.submitButton().disabled).toBe(true);

    dialog.httpMock.expectOne(CANDIDATES_URL).flush({ items: [CANDIDATE] });
    await settle();

    expect(dialog.root.querySelector('[role="progressbar"]')).toBeNull();
    expect([...dialog.root.querySelectorAll('mat-label')].map(text)).toEqual([
      'پیش‌فاکتور قبلی',
      'دلیل',
    ]);
    expect(dialog.submitButton().disabled).toBe(false);
  });

  it('starts each option with the number, and disables a refused one with its reason', async () => {
    const dialog = await opened();

    expect(await dialog.options()).toEqual([
      { text: '1405090801 · ۱۰۰٬۰۰۰٬۰۰۰ ریال · تأییدشده', disabled: false },
      {
        text: '1405091801 · ۱۰۰٬۰۰۰٬۰۰۰ ریال · باطل پیش‌فاکتور قبلی از پیش جایگزین شده است.',
        disabled: true,
      },
    ]);
  });

  it('says how the chosen one ends, with its amounts and that the deal leaves the plan', async () => {
    const dialog = await opened();
    expect(text(dialog.root)).not.toContain('با ثبت');

    await dialog.choose('1405090801');

    expect(text(dialog.root)).toContain('با ثبت، پیش‌فاکتور 1405090801 مختومه می شود.');
    expect(dialog.root.querySelector('table[aria-label="اثر بر پیش‌پرداخت"]')).not.toBeNull();
    expect(text(dialog.root)).toContain('به اعتبار مشتری: ۱۴٬۰۰۰٬۰۰۰ ریال');
    expect(text(dialog.root)).toContain(NOT_IN_PLAN);
  });

  it.each([
    ['the new one is approved', { ...NEW_PROFORMA, status: 'approved' } as const, CANDIDATE],
    ['the old one was never approved', NEW_PROFORMA, { ...CANDIDATE, status: 'awaiting' } as const],
  ])('says nothing of the plan when %s', async (_case, proforma, candidate) => {
    const dialog = await opened('replacement', [candidate], proforma);
    await dialog.choose('1405090801');

    expect(text(dialog.root)).toContain('با ثبت');
    expect(text(dialog.root)).not.toContain(NOT_IN_PLAN);
  });

  it('asks for the old one and a reason before recording a replacement', async () => {
    const dialog = await opened();
    await dialog.submit();

    expect(dialog.errors()).toEqual(['پیش‌فاکتور قبلی را انتخاب کنید.', 'دلیل را بنویسید.']);
  });

  it('sends the version, the status and the amounts it showed, and closes', async () => {
    const dialog = await opened();
    await dialog.choose('1405090801');
    await dialog.giveReason('  تغییر سایز کابل ');
    await dialog.submit();

    const request = dialog.httpMock.expectOne({ method: 'POST', url: LINK_URL });
    expect(request.request.body).toEqual({
      kind: 'replacement',
      targetReference: 'r0',
      expectedVersion: 2,
      expectedTargetStatus: 'approved',
      expectedToCredit: 14000000,
      expectedReleased: 24000000,
      reason: 'تغییر سایز کابل',
    });
    request.flush(null, NO_CONTENT);
    await settle();
    expect(dialog.close).toHaveBeenCalledWith(true);
  });

  it('records an add-on with no reason, saying the original stays as it is', async () => {
    const dialog = await opened('add-on');
    await dialog.choose('1405090801');
    expect(text(dialog.root)).toContain('پیش‌فاکتور 1405090801 تغییری نمی کند.');
    expect(dialog.root.querySelector('table')).toBeNull();
    expect(text(dialog.root)).not.toContain(NOT_IN_PLAN);
    await dialog.submit();

    const request = dialog.httpMock.expectOne(LINK_URL);
    expect(request.request.body).toEqual({
      kind: 'add-on',
      targetReference: 'r0',
      expectedVersion: 2,
      expectedTargetStatus: 'approved',
    });
    request.flush(null, NO_CONTENT);
    await settle();
  });

  it('reads the choices again when the old one changed, dropping the old figures', async () => {
    const dialog = await opened();
    await dialog.choose('1405090801');
    await dialog.giveReason('تغییر سایز کابل');
    await dialog.submit();
    dialog.httpMock.expectOne(LINK_URL).flush(answered('proforma-ending-changed'), CONFLICT);
    await settle();

    expect(dialog.changed).toHaveBeenCalledOnce();
    expect(dialog.alert()).toContain('دوباره ببینید');
    expect(dialog.root.querySelector('table')).toBeNull();
    expect(dialog.submitButton().disabled).toBe(true);

    const fresh = { ...CANDIDATE.replacement.ending!, toCredit: 9000000 };
    dialog.httpMock.expectOne(CANDIDATES_URL).flush({
      items: [{ ...CANDIDATE, replacement: { ...CANDIDATE.replacement, ending: fresh } }],
    });
    await settle();

    expect(dialog.alert()).toContain('دوباره ببینید');
    expect(await dialog.chosen()).toBe('');
    await dialog.choose('1405090801');
    expect(text(dialog.root)).toContain('به اعتبار مشتری: ۹٬۰۰۰٬۰۰۰ ریال');
    expect(dialog.root.querySelector('textarea')?.value).toBe('تغییر سایز کابل');
    await dialog.submit();
    const again = dialog.httpMock.expectOne(LINK_URL);
    expect(again.request.body).toMatchObject({ expectedToCredit: 9000000 });
    again.flush(null, NO_CONTENT);
    await settle();
  });

  it('offers no choice while the choices are read again, so refused figures can’t come back', async () => {
    const dialog = await opened();
    await dialog.choose('1405090801');
    await dialog.giveReason('تغییر سایز کابل');
    await dialog.submit();
    dialog.httpMock.expectOne(LINK_URL).flush(answered('proforma-ending-changed'), CONFLICT);
    await settle();

    // By hand: the select's harness would wait for the read that is on its way.
    dialog.root.querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
    await settle();
    expect(document.querySelectorAll('mat-option')).toHaveLength(0);

    dialog.httpMock.expectOne(CANDIDATES_URL).flush({ items: [CANDIDATE] });
    await settle();
    expect(await dialog.options()).toHaveLength(1);
  });

  it('takes no choice that is refused: the field asks for another and nothing is sent', async () => {
    const dialog = await opened();
    const component = dialog.fixture.componentInstance as ProformaLinkDialog;
    component['linkForm'].target().value.set('r3');
    await dialog.giveReason('تغییر سایز کابل');
    await dialog.submit();

    dialog.httpMock.expectNone(LINK_URL);
    expect(dialog.errors()).toEqual(['پیش‌فاکتور قبلی را انتخاب کنید.']);
    expect(text(dialog.root)).not.toContain('از پیش باطل است');
  });

  it('sends nothing more once the pro-forma itself changed', async () => {
    const dialog = await opened();
    await dialog.choose('1405090801');
    await dialog.giveReason('تغییر سایز کابل');
    await dialog.submit();
    dialog.httpMock.expectOne(LINK_URL).flush(answered('proforma-changed'), CONFLICT);
    await settle();

    expect(dialog.changed).toHaveBeenCalledOnce();
    expect(dialog.alert()).toContain('توسط کاربر دیگری تغییر کرده است');
    expect(dialog.root.querySelector('table')).toBeNull();
    expect(dialog.submitButton().disabled).toBe(true);
  });

  it('keeps everything as it was when the answer can be asked for again', async () => {
    const dialog = await opened();
    await dialog.choose('1405090801');
    await dialog.giveReason('تغییر سایز کابل');
    await dialog.submit();
    dialog.httpMock
      .expectOne(LINK_URL)
      .flush(answered('sales-data-unavailable'), { status: 503, statusText: 'Unavailable' });
    await settle();

    expect(dialog.changed).not.toHaveBeenCalled();
    expect(dialog.alert()).toContain('اطلاعات نوسا در دسترس نیست');
    expect(dialog.root.querySelector('table')).not.toBeNull();
    expect(dialog.submitButton().disabled).toBe(false);
  });

  it('says there is no other pro-forma to link to', async () => {
    const dialog = await opened('replacement', []);

    expect(text(dialog.root)).toContain('این مشتری پیش‌فاکتور دیگری ندارد.');
    expect(dialog.root.querySelector('mat-select')).toBeNull();
    expect(dialog.submitButton().disabled).toBe(true);
  });

  it('says the choices could not be read, and reads them again', async () => {
    const dialog = setUp(ProformaLinkDialog, { proforma: NEW_PROFORMA, kind: 'add-on' });
    dialog.httpMock
      .expectOne(CANDIDATES_URL)
      .flush(answered('sales-data-unavailable'), { status: 503, statusText: 'Unavailable' });
    await settle();
    expect(dialog.alert()).toContain('اطلاعات نوسا در دسترس نیست.');

    [...dialog.root.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => text(button) === 'تلاش دوباره')!
      .click();
    TestBed.inject(ApplicationRef).tick();
    dialog.httpMock.expectOne(CANDIDATES_URL).flush({ items: [CANDIDATE] });
    await settle();
    expect(dialog.root.querySelector('mat-select')).not.toBeNull();
  });
});

describe('ProformaUnlinkDialog', () => {
  const LINK: AppProformaLink = {
    kind: 'replacement',
    reference: 'r5',
    number: '1405100501',
    status: 'awaiting',
    holder: 'r5',
    holderVersion: 3,
    reason: 'تغییر سایز کابل',
    by: 'فرهادی',
    at: '2026-12-31T05:30:00.000Z',
  };
  const REMOVAL_URL = '/api/finance/proformas/r5/link-removal';
  const open = () => setUp(ProformaUnlinkDialog, { proforma: AWAITING_PROFORMA, link: LINK });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is titled as its button, says it brings nothing back, and needs a reason', async () => {
    const dialog = open();
    await dialog.submit();

    expect(text(dialog.root.querySelector('h2'))).toBe('حذف پیوند 1405100501');
    expect(text(dialog.root)).toContain('هیچ وضعیت یا مبلغی را برنمی گرداند');
    expect(dialog.errors()).toEqual(['دلیل را بنویسید.']);
  });

  it('sends the holder’s version to the holder, and closes', async () => {
    const dialog = open();
    await dialog.giveReason(' اشتباه انتخاب شد ');
    await dialog.submit();

    const request = dialog.httpMock.expectOne({ method: 'POST', url: REMOVAL_URL });
    expect(request.request.body).toEqual({ expectedVersion: 3, reason: 'اشتباه انتخاب شد' });
    request.flush(null, NO_CONTENT);
    await settle();
    expect(dialog.close).toHaveBeenCalledWith(true);
  });

  it.each(['proforma-changed', 'proforma-link-not-found'])(
    'has the page read again on %s, and sends nothing more',
    async (type) => {
      const dialog = open();
      await dialog.giveReason('اشتباه انتخاب شد');
      await dialog.submit();
      dialog.httpMock.expectOne(REMOVAL_URL).flush(answered(type), CONFLICT);
      await settle();

      expect(dialog.changed).toHaveBeenCalledOnce();
      expect(dialog.alert()).not.toBe('');
      expect(dialog.submitButton().disabled).toBe(true);
    },
  );
});
