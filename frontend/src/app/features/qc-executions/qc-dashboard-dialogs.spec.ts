import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it } from 'vitest';

import { QcEquipmentDetailsDialog } from './qc-equipment-details-dialog';
import { QcInspectorDetailsDialog } from './qc-inspector-details-dialog';
import { QcVisitDetailsDialog } from './qc-visit-details-dialog';
import { BRAIDER, DASHBOARD, EXTRUDER, LATER_VISIT, visit } from './testing/qc-dashboard';

async function render<T>(component: Type<T>, data: unknown) {
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(component);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

const text = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

const facts = (root: HTMLElement) =>
  Object.fromEntries(
    Array.from(root.querySelectorAll('.qc-figures > div')).map((tile) => [
      text(tile.querySelector('dt')),
      text(tile.querySelector('dd')),
    ]),
  );

function tableRows(root: HTMLElement, header: string): string[][] {
  const table = Array.from(root.querySelectorAll('table')).find((candidate) =>
    Array.from(candidate.querySelectorAll('th')).some((cell) => text(cell) === header),
  );
  return Array.from(table?.querySelectorAll('tbody tr') ?? []).map((row) =>
    Array.from(row.querySelectorAll('td')).map((cell) => text(cell)),
  );
}

describe('QcVisitDetailsDialog', () => {
  it('shows the visit’s facts and every activity with its notes', async () => {
    const root = await render(QcVisitDetailsDialog, { visit: LATER_VISIT });

    expect(text(root.querySelector('h2'))).toBe('جزئیات بازدید');
    expect(facts(root)).toEqual({
      'زمان بازدید': '۱۴۰۵/۰۷/۰۱ ۱۰:۳۰',
      بازرس: 'نیکروش',
      'شماره ردیابی': 'TR-102',
      'فاصله از بازدید قبلی تجهیز': '۲ ساعت',
    });
    expect(
      Array.from(root.querySelectorAll('.visit-activities__item')).map((item) => [
        text(item.querySelector('.visit-activities__name')),
        text(item.querySelector('.visit-activities__notes')),
      ]),
    ).toEqual([
      ['بازرسی ابعادی', 'بدون توضیحات'],
      ['کنترل چاپ', 'چاپ کمرنگ'],
    ]);
  });
});

describe('QcEquipmentDetailsDialog', () => {
  it('shows the equipment’s figures, its activities’ intervals and its own visits, newest first', async () => {
    const root = await render(QcEquipmentDetailsDialog, {
      equipment: EXTRUDER,
      visits: [...DASHBOARD.visits, visit({ visitId: 'other', equipmentId: 'e9' })],
      endsNow: true,
    });

    expect(text(root.querySelector('h2'))).toBe('اکسترودر 1');
    expect(facts(root)).toMatchObject({
      بازدیدها: '۲',
      فعالیت‌ها: '۳',
      'آخرین بازدید': '۱۴۰۵/۰۷/۰۱ ۱۰:۳۰',
      'میانگین فاصله بازدیدها': '۲ ساعت',
      'بیشترین فاصله بازدیدها': '۲ ساعت',
    });
    expect(tableRows(root, 'فعالیت')).toEqual([
      ['بازرسی ابعادی', '۲', '۱۴۰۵/۰۷/۰۱ ۱۰:۳۰', '۲ ساعت', '۲ ساعت'],
    ]);
    expect(Array.from(root.querySelectorAll('mat-panel-title')).map(text)).toEqual([
      '۱۴۰۵/۰۷/۰۱ ۱۰:۳۰',
      '۱۴۰۵/۰۷/۰۱ ۰۸:۳۰',
    ]);
  });

  it('says an equipment without a visit has none, neutrally', async () => {
    const root = await render(QcEquipmentDetailsDialog, {
      equipment: BRAIDER,
      visits: DASHBOARD.visits,
      endsNow: true,
    });

    expect(facts(root)['آخرین بازدید']).toBe('بدون ثبت در این بازه');
    expect(tableRows(root, 'فعالیت')).toEqual([
      ['بازرسی ظاهری', '۰', 'بدون ثبت در این بازه', 'قابل محاسبه نیست', 'قابل محاسبه نیست'],
    ]);
    expect(text(root.querySelector('.visit-timeline__empty'))).toBe(
      'در این بازه بازدیدی ثبت نشده است.',
    );
  });
});

describe('QcInspectorDetailsDialog', () => {
  it('shows no gap to a visit before the shifts apart', async () => {
    const root = await render(QcInspectorDetailsDialog, {
      inspector: DASHBOARD.inspectors[0],
      visits: [
        visit({
          visitId: 'next-later',
          performedAt: '2026-09-24T05:00:00.000Z',
          minutesSinceInspectorsPreviousVisit: 45,
        }),
        visit({ visitId: 'next-first', performedAt: '2026-09-24T04:15:00.000Z' }),
        visit({ visitId: 'day-before', performedAt: '2026-09-23T08:15:00.000Z' }),
      ],
    });

    expect(
      Array.from(root.querySelectorAll('.visit-timeline__facts')).map(
        (facts) => text(facts.querySelector('dt')) + ': ' + text(facts.querySelector('dd')),
      ),
    ).toEqual([
      'فاصله از بازدید قبلی بازرس: ۴۵ دقیقه',
      'فاصله از بازدید قبلی بازرس: قابل محاسبه نیست',
      'فاصله از بازدید قبلی بازرس: قابل محاسبه نیست',
    ]);
  });

  it('derives what the inspector did from the visits', async () => {
    const root = await render(QcInspectorDetailsDialog, {
      inspector: DASHBOARD.inspectors[0],
      visits: DASHBOARD.visits,
    });

    expect(text(root.querySelector('h2'))).toBe('نیکروش');
    expect(facts(root)).toMatchObject({ بازدیدها: '۲', فعالیت‌ها: '۳', 'تجهیزات بازدیدشده': '۱' });
    expect(tableRows(root, 'تجهیز')).toEqual([['اکسترودر 1', '۲', '۳', '۱۴۰۵/۰۷/۰۱ ۱۰:۳۰']]);
    expect(tableRows(root, 'فعالیت')).toEqual([
      ['بازرسی ابعادی', '۲'],
      ['کنترل چاپ', '۱'],
    ]);
    expect(Array.from(root.querySelectorAll('.qc-tracking-numbers li')).map(text)).toEqual([
      'TR-102',
      'TR-101',
    ]);
    expect(Array.from(root.querySelectorAll('mat-panel-title')).map(text)).toEqual([
      '۱۴۰۵/۰۷/۰۱ ۱۰:۳۰',
      '۱۴۰۵/۰۷/۰۱ ۰۸:۳۰',
    ]);
  });
});
