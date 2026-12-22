import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { AppSalesPlanDecision } from '../../core/finance/sales-plan-gateway';
import { PROBLEM } from '../../core/http/problem-details';
import {
  dataUntilText,
  DECISION_KIND_LABELS,
  decisionTotals,
  figureName,
  figureText,
  figureTitle,
  invoicesWithoutProformaText,
  periodLabel,
  planCustomerText,
  rangeRefusal,
  recordLink,
  waitingTexts,
} from './sales-plan-labels';

const decision = (overrides: Partial<AppSalesPlanDecision>): AppSalesPlanDecision => ({
  kind: 'overdue-firm',
  dueDate: null,
  amount: 1000,
  customer: null,
  title: '',
  proformaReference: null,
  ...overrides,
});

const refusal = (type: string) =>
  new HttpErrorResponse({ status: 400, error: { type, title: '', status: 400 } });

describe('the sales cash plan’s words', () => {
  it('names the nine kinds of decision, in the contract’s order', () => {
    expect(Object.entries(DECISION_KIND_LABELS)).toEqual([
      ['overdue-firm', 'تعهد قطعی سررسیدگذشته'],
      ['overdue-forecast', 'پیش‌بینی سررسیدگذشته'],
      ['bounced-cheque', 'چک برگشتی'],
      ['bounced-cheque-awaiting', 'چک برگشتی در انتظار وصول'],
      ['cheque-mismatch', 'مغایرت چک'],
      ['receipt-mismatch', 'مغایرت دریافت'],
      ['proforma-mismatch', 'مغایرت پیش‌فاکتور'],
      ['proforma-missing', 'پیش‌فاکتور یافت نشد'],
      ['incomplete-terms', 'شرایط تسویه ناقص'],
    ]);
  });

  it('names a period by its Jalali month, or its Jalali day', () => {
    expect(periodLabel('month', '2026-12-22')).toBe('دی ۱۴۰۵');
    expect(periodLabel('day', '2027-01-22')).toBe('۱۴۰۵/۱۱/۰۲');
  });

  it('groups an amount in Persian digits, «—» for zero', () => {
    expect(figureText(20000000)).toBe('۲۰٬۰۰۰٬۰۰۰');
    expect(figureText(0)).toBe('—');
  });

  it('names a figure’s button and titles its dialog', () => {
    expect(figureName('received', 'دی ۱۴۰۵', 20000000)).toBe('وصول‌شده دی ۱۴۰۵: ۲۰٬۰۰۰٬۰۰۰ ریال');
    expect(figureTitle('cheques', 'بهمن ۱۴۰۵')).toBe('چک‌های دریافتی · بهمن ۱۴۰۵');
  });

  it('totals each kind present, in the contract’s order whatever the list’s', () => {
    expect(
      decisionTotals([
        decision({ kind: 'incomplete-terms', amount: 5 }),
        decision({ kind: 'overdue-firm', amount: 30000000 }),
        decision({ kind: 'overdue-firm', amount: 1000000 }),
      ]),
    ).toEqual([
      'تعهد قطعی سررسیدگذشته: ۲ مورد، ۳۱٬۰۰۰٬۰۰۰ ریال',
      'شرایط تسویه ناقص: ۱ مورد، ۵ ریال',
    ]);
  });

  it('names a customer by name, else by code, else as unknown', () => {
    expect(planCustomerText({ detailCode: '02/1/002', name: 'الکتریک پارس' })).toBe('الکتریک پارس');
    expect(planCustomerText({ detailCode: '02/1/002', name: null })).toBe('02/1/002');
    expect(planCustomerText(null)).toBe('نامشخص');
  });

  it('leads a record to its pro-forma, else to its customer’s account, else nowhere', () => {
    const customer = { detailCode: '02/1/002', name: null };

    expect(recordLink({ proformaReference: '20-1', customer })).toEqual([
      '/finance/proformas',
      '20-1',
    ]);
    expect(recordLink({ proformaReference: null, customer })).toEqual([
      '/finance/customer-accounts',
      '02/1/002',
    ]);
    expect(recordLink({ proformaReference: null, customer: null })).toBeNull();
  });

  it('says what the plan does not hold', () => {
    expect(invoicesWithoutProformaText({ count: 88, amount: 1770379815710 })).toBe(
      '۸۸ فاکتور به مبلغ ۱٬۷۷۰٬۳۷۹٬۸۱۵٬۷۱۰ ریال پیش‌فاکتور ندارد و در تعهد قطعی نیامده است.',
    );
    expect(dataUntilText('2027-02-24')).toBe('داده‌های تراز تا ۱۴۰۵/۱۲/۰۵ ادامه دارد.');
    expect(waitingTexts({ unallocated: 47500000, credit: 0 })).toEqual([
      'تخصیص‌نیافته: ۴۷٬۵۰۰٬۰۰۰ ریال',
      'اعتبار مصرف‌نشده: ۰ ریال',
    ]);
  });

  it('words a refused range, and nothing else', () => {
    expect(rangeRefusal(refusal(PROBLEM.salesPlanRangeInvalid))).toBe(
      'پایان بازه نباید پیش از آغاز آن باشد.',
    );
    expect(rangeRefusal(refusal(PROBLEM.salesPlanRangeTooLong))).toBe(
      'بازه گزارش حداکثر 120 ماه یا 366 روز است.',
    );
    expect(rangeRefusal(refusal(PROBLEM.validationError))).toBeNull();
    expect(rangeRefusal(new Error('network'))).toBeNull();
  });
});
