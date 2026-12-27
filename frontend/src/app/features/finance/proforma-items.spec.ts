import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AppProformaLines, ProformasGateway } from '../../core/finance/proformas-gateway';
import { endAlignedColumns } from '../../ui/testing/end-aligned-columns';
import { ProformaItems } from './proforma-items';
import { ADJUSTMENT_LINE, DISCOUNTED_LINES, PLAIN_LINES } from './testing/proforma-lines';

const DISCOUNTED: AppProformaLines = { items: DISCOUNTED_LINES, total: 165920000 };

async function render(...answers: Observable<AppProformaLines>[]) {
  const lines = vi.fn<ProformasGateway['lines']>();
  for (const answer of answers) {
    lines.mockReturnValueOnce(answer);
  }
  TestBed.configureTestingModule({
    providers: [{ provide: ProformasGateway, useValue: { lines } }],
  });
  const fixture = TestBed.createComponent(ProformaItems);
  fixture.componentRef.setInput('reference', 'r1');
  await fixture.whenStable();
  return { fixture, lines, root: fixture.nativeElement as HTMLElement };
}

const failing = (status: number, type?: string) =>
  throwError(
    () =>
      new HttpErrorResponse({
        status,
        error: type ? { type: `https://my-api-doc.dev/problems/${type}`, status } : null,
      }),
  );

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

const cells = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll(selector)].map((row) => [...row.querySelectorAll('th, td')].map(text));

const headers = (root: HTMLElement) => cells(root, 'thead tr')[0];
const rows = (root: HTMLElement) => cells(root, 'tbody tr');

describe('ProformaItems', () => {
  it('reads the lines of its pro-forma into a table named «اقلام», in its own section', async () => {
    const { root, lines } = await render(of(DISCOUNTED));

    expect(lines).toHaveBeenCalledExactlyOnceWith('r1');
    expect(text(root.querySelector('section h2'))).toBe('اقلام');
    expect(root.querySelector('table')?.getAttribute('aria-label')).toBe('اقلام');
  });

  it('shows the discount column only when a line has a discount', async () => {
    const { root } = await render(of(DISCOUNTED));

    expect(headers(root)).toEqual([
      'کالا',
      'کد کالا',
      'مقدار',
      'قیمت واحد (ریال)',
      'تخفیف (ریال)',
      'مبلغ ردیف (ریال)',
    ]);
    expect(rows(root)).toEqual([
      ['کابل افشان ۲×۱٫۵', '101', '۱٬۰۰۰ متر', '۱۰۰٬۰۰۰', '۴٬۰۸۰٬۰۰۰', '۹۵٬۹۲۰٬۰۰۰'],
      ['سیم مفتولی ۱×۴', '205', '۵۰۰ متر', '۱۴۰٬۰۰۰', '-', '۷۰٬۰۰۰٬۰۰۰'],
    ]);
  });

  it('leaves the adjustment columns out when nothing uses them', async () => {
    const { root } = await render(of({ items: PLAIN_LINES, total: 100000 }));

    expect(headers(root)).toEqual([
      'کالا',
      'کد کالا',
      'مقدار',
      'قیمت واحد (ریال)',
      'مبلغ ردیف (ریال)',
    ]);
    expect(rows(root)[0][2]).toBe('۱۲٫۵ متر');
  });

  it('totals the lines in a footer row, under the line amounts', async () => {
    const { root } = await render(of(DISCOUNTED));

    expect(cells(root, 'tfoot tr')).toEqual([['جمع اقلام', '', '', '', '', '۱۶۵٬۹۲۰٬۰۰۰']]);
  });

  it('writes a line amount and a total of zero as «۰», not as nothing', async () => {
    const { root } = await render(of({ items: [{ ...ADJUSTMENT_LINE, amount: 0 }], total: 0 }));

    expect(rows(root)[0].at(-1)).toBe('۰');
    expect(cells(root, 'tfoot tr')[0].at(-1)).toBe('۰');
  });

  it('gives an adjustment its title and «-» for what it has none of', async () => {
    const { root } = await render(of({ items: [ADJUSTMENT_LINE], total: 250000 }));

    expect(rows(root)).toEqual([['هزینه بسته‌بندی', '-', '-', '-', '۲۵۰٬۰۰۰']]);
  });

  it('end-aligns the amounts and quantities, header and value alike', async () => {
    const { root } = await render(of(DISCOUNTED));

    const amounts = [false, false, true, true, true, true];
    expect(endAlignedColumns(root)).toEqual({ headers: amounts, cells: amounts });
  });

  it('says so in a sentence, with no table, when the pro-forma has no lines', async () => {
    const { root } = await render(of({ items: [], total: 0 }));

    expect(text(root)).toContain('قلمی برای این پیش‌فاکتور در نوسا ثبت نشده است.');
    expect(root.querySelector('table')).toBeNull();
  });

  it('says Nosa could not be read, and reads again on «تلاش دوباره»', async () => {
    const { root, fixture, lines } = await render(
      failing(503, 'sales-data-unavailable'),
      of(DISCOUNTED),
    );
    const alert = root.querySelector('section [role="alert"]');
    expect(text(alert)).toContain('اقلام پیش‌فاکتور از نوسا خوانده نشد.');
    const retry = alert?.querySelector('button');
    expect(text(retry)).toBe('تلاش دوباره');

    retry?.click();
    await fixture.whenStable();

    expect(lines).toHaveBeenCalledTimes(2);
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(rows(root)).toHaveLength(2);
  });

  it('says only that they did not load for any other failure', async () => {
    const { root } = await render(failing(500));

    expect(text(root.querySelector('[role="alert"]'))).toContain('اقلام پیش‌فاکتور بارگذاری نشد.');
    expect(text(root.querySelector('[role="alert"] button'))).toBe('تلاش دوباره');
  });
});
