import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AppQcDashboardIssue } from '../../core/qc/qc-executions-gateway';
import { QcIssuesSheet } from './qc-issues-sheet';
import { issue } from './testing/qc-dashboard';

const EMPTY = 'در این بازه ایرادی گزارش نشده است.';

async function rendered(issues: readonly AppQcDashboardIssue[]) {
  const fixture = TestBed.createComponent(QcIssuesSheet);
  fixture.componentRef.setInput('issues', issues);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    Array.from(root.querySelectorAll(selector)).map((node) => node.textContent?.trim());
  const rows = () =>
    Array.from(root.querySelectorAll('tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim()),
    );
  return { root, texts, rows };
}

describe('QcIssuesSheet', () => {
  it('is headed «ایرادهای گزارش‌شده», counting the issues', async () => {
    const { texts } = await rendered([issue(), issue({ executionId: 'x2' })]);

    expect(texts('h2')).toEqual(['ایرادهای گزارش‌شده']);
    expect(texts('[role="status"]')).toEqual(['۲ نتیجه']);
  });

  it('shows each issue under its headers, in the order given, on Tehran’s clock', async () => {
    const { texts, rows } = await rendered([
      issue({ performedAt: '2026-09-23T06:30:00.000Z' }),
      issue({
        executionId: 'x2',
        equipmentName: 'بریدر 1',
        activityName: 'بازرسی ظاهری',
        performedByName: 'رضایی',
        performedAt: '2026-09-23T08:00:00.000Z',
        trackingNumber: 'TR-102',
        notes: 'لبه ناصاف',
      }),
    ]);

    expect(texts('th')).toEqual([
      'تجهیز',
      'فعالیت',
      'بازرس',
      'زمان ثبت',
      'شماره ردیابی',
      'توضیحات',
    ]);
    expect(rows()).toEqual([
      ['اکسترودر 1', 'بازرسی ابعادی', 'نیکروش', '۱۴۰۵/۰۷/۰۱ ۱۰:۰۰', 'TR-101', 'خراش جزئی'],
      ['بریدر 1', 'بازرسی ظاهری', 'رضایی', '۱۴۰۵/۰۷/۰۱ ۱۱:۳۰', 'TR-102', 'لبه ناصاف'],
    ]);
  });

  it('keeps the line breaks of the notes', async () => {
    const { root } = await rendered([issue({ notes: 'خراش\nروی روکش' })]);

    // The class is what keeps the break on screen: jsdom applies no stylesheet.
    expect(root.querySelector('.qc-issues__notes')?.textContent).toBe('خراش\nروی روکش');
  });

  it('pages a long list, the count staying on the whole of it', async () => {
    const { texts, rows } = await rendered(
      Array.from({ length: 11 }, (_, index) => issue({ executionId: `x${index}` })),
    );

    expect(rows()).toHaveLength(10);
    expect(texts('[role="status"]')).toContain('۱۱ نتیجه');
  });

  it('says so outside the table when the range has no issue', async () => {
    const { root, texts, rows } = await rendered([]);

    expect(texts('[role="status"]')).toEqual(['۰ نتیجه']);
    expect(rows()).toEqual([]);
    const message = Array.from(root.querySelectorAll('p')).find(
      (paragraph) => paragraph.textContent?.trim() === EMPTY,
    );
    expect(message).toBeDefined();
    expect(message?.closest('table')).toBeNull();
  });
});
