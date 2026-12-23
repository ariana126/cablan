import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AppProformaFlag, AppProformaStatus } from '../../core/finance/proformas-gateway';
import { ProformaFlagTag } from './proforma-flag-tag';
import { ProformaStatusBadge } from './proforma-status-badge';

@Component({
  imports: [ProformaFlagTag, ProformaStatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-proforma-status-badge [status]="status()" />
    <app-proforma-flag-tag [flag]="flag()" />
  `,
})
class Host {
  readonly status = signal<AppProformaStatus>('awaiting');
  readonly flag = signal<AppProformaFlag>('expired');
}

async function render(status: AppProformaStatus, flag: AppProformaFlag) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.status.set(status);
  fixture.componentInstance.flag.set(flag);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const textOf = (selector: string) =>
    root.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  return {
    status: textOf('app-proforma-status-badge'),
    flag: textOf('app-proforma-flag-tag'),
    root,
  };
}

describe('the pro-forma tags', () => {
  it.each([
    ['awaiting', 'در انتظار تأیید'],
    ['approved', 'تأییدشده'],
    ['void', 'باطل'],
    ['closed', 'مختومه'],
  ] as const)('reads a %s pro-forma’s status as exactly its word', async (status, label) => {
    expect((await render(status, 'expired')).status).toBe(label);
  });

  it.each([
    ['expires-soon', 'نزدیک به پایان اعتبار'],
    ['expired', 'منقضی'],
    ['no-validity-date', 'اطلاعات ناقص: تاریخ اعتبار ثبت نشده'],
    ['no-detail-code', 'مشتری بدون کد تفصیلی'],
    ['invoice-to-convert', 'فاکتور تبدیل‌نشده'],
    ['invoice-mismatch', 'مغایرت فاکتور'],
    ['customer-mismatch', 'مغایرت مشتری'],
    ['bounced-cheque', 'چک برگشتی'],
    ['bounced-cheque-awaiting', 'چک برگشتی در انتظار وصول'],
    ['undecided-return', 'مرجوعی تعیین‌تکلیف‌نشده'],
    ['return-mismatch', 'مغایرت مرجوعی'],
  ] as const)('reads the %s flag as exactly its label, the icon hidden', async (flag, label) => {
    const { flag: shown, root } = await render('awaiting', flag);

    expect(shown).toBe(label);
    for (const icon of root.querySelectorAll('mat-icon')) {
      expect(icon.getAttribute('aria-hidden')).toBe('true');
    }
  });
});
