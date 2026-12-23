import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { AppProformaDetail, AppProformaLink } from '../../core/finance/proformas-gateway';
import { ProformaLinks } from './proforma-links';
import { AWAITING_PROFORMA } from './testing/proforma-detail';

const OWN: AppProformaLink = {
  kind: 'replacement',
  reference: 'k 1/2',
  number: '1405090801',
  status: 'void',
  holder: 'r1',
  holderVersion: 1,
  reason: 'تغییر سایز کابل',
  by: 'فرهادی',
  at: '2026-12-31T05:30:00.000Z',
};

const ADD_ON: AppProformaLink = {
  ...OWN,
  kind: 'add-on',
  reference: 'r5',
  number: '1405100501',
  status: 'awaiting',
  holder: 'r5',
  holderVersion: 4,
  reason: null,
};

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

async function rendered(fields: Partial<AppProformaDetail>) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(ProformaLinks);
  fixture.componentRef.setInput('proforma', { ...AWAITING_PROFORMA, ...fields });
  const record = vi.fn();
  const remove = vi.fn();
  fixture.componentInstance.record.subscribe(record);
  fixture.componentInstance.remove.subscribe(remove);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    root,
    record,
    remove,
    items: () => [...root.querySelectorAll('li')],
    buttons: () => [...root.querySelectorAll<HTMLButtonElement>('button')],
  };
}

describe('ProformaLinks', () => {
  it('offers both links while it can be linked, saying there is none yet', async () => {
    const { root, record, buttons } = await rendered({ canLink: true });

    expect(text(root.querySelector('h2'))).toBe('پیوندها');
    expect(text(root)).toContain('پیوندی ثبت نشده است.');
    expect(buttons().map(text)).toEqual(['ثبت جایگزینی', 'ثبت الحاقیه']);
    buttons().forEach((button) => button.click());
    expect(record.mock.calls).toEqual([['replacement'], ['add-on']]);
  });

  it('lists its own link first and then those that point at it, each with status and reason alone', async () => {
    const { items, buttons } = await rendered({ link: OWN, linkedFrom: [ADD_ON] });

    expect(items().map(text)).toEqual([
      'جایگزین پیش‌فاکتور 1405090801 باطل تغییر سایز کابل حذف پیوند 1405090801',
      'دارای الحاقیه 1405100501 در انتظار تأیید حذف پیوند 1405100501',
    ]);
    expect(buttons().map(text)).toEqual(['حذف پیوند 1405090801', 'حذف پیوند 1405100501']);
  });

  it.each([
    [{ link: { ...OWN, kind: 'add-on' } as const }, 'الحاقیه پیش‌فاکتور 1405090801'],
    [{ linkedFrom: [{ ...ADD_ON, kind: 'replacement' } as const] }, 'جایگزین‌شده با 1405100501'],
  ])('names the other two sides (%#)', async (fields, relation) => {
    const { items } = await rendered(fields);
    expect(text(items()[0])).toContain(relation);
  });

  it('leads to the other pro-forma’s page', async () => {
    const { root } = await rendered({ link: OWN });
    expect(root.querySelector('li a')?.getAttribute('href')).toBe('/finance/proformas/k%201%2F2');
  });

  it('names one Nosa no longer holds by its reference, with no page to lead to, still removable', async () => {
    const lost = { ...ADD_ON, kind: 'replacement', number: null } as const;
    const { root, items, buttons, remove } = await rendered({ linkedFrom: [lost] });

    expect(text(items()[0])).toContain('جایگزین‌شده با r5 (در نوسا یافت نشد)');
    expect(root.querySelector('li a')).toBeNull();
    expect(buttons().map(text)).toEqual(['حذف پیوند r5']);
    buttons()[0].click();
    expect(remove).toHaveBeenCalledWith(lost);
  });
});
