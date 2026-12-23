import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AppEnding } from '../../core/finance/proformas-gateway';
import { ProformaEndingSummary } from './proforma-ending-summary';
import { AN_ENDING, EMPTY_ENDING } from './testing/proforma-link';

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

async function rendered(ending: AppEnding | null): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(ProformaEndingSummary);
  fixture.componentRef.setInput('ending', ending);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('ProformaEndingSummary', () => {
  it('shows a row per prepayment touched, then what goes to the customer’s credit in all', async () => {
    const root = await rendered(AN_ENDING);

    const table = root.querySelector('table[aria-label="اثر بر پیش‌پرداخت"]');
    expect([...(table?.querySelectorAll('thead th') ?? [])].map(text)).toEqual([
      'تعهد',
      'آزادشده',
      'به اعتبار مشتری',
    ]);
    expect([...(table?.querySelectorAll('tbody td') ?? [])].map(text)).toEqual([
      'پیش‌پرداخت',
      '۲۴٬۰۰۰٬۰۰۰',
      '۱۴٬۰۰۰٬۰۰۰',
    ]);
    expect(text(root)).toContain('به اعتبار مشتری: ۱۴٬۰۰۰٬۰۰۰ ریال');
  });

  it('still says 0 goes to credit when only unpaid money is released', async () => {
    const root = await rendered({ ...AN_ENDING, toCredit: 0 });

    expect(root.querySelector('table')).not.toBeNull();
    expect(text(root)).toContain('به اعتبار مشتری: ۰ ریال');
  });

  it.each([[EMPTY_ENDING], [null]])('shows nothing when nothing moves (%o)', async (ending) => {
    expect(text(await rendered(ending))).toBe('');
  });
});
