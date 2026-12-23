import { describe, expect, it } from 'vitest';

import { AppObligation, AppSettlementTerm } from '../../core/finance/proformas-gateway';
import {
  AMOUNT_KIND_LABELS,
  DUE_BASIS_LABELS,
  METHOD_LABELS,
  methodsText,
  obligationKindText,
  obligationStateText,
  obligationTitle,
  termAmountText,
  termDueText,
  termsStateText,
  termsSumText,
} from './settlement-labels';

const TERM: AppSettlementTerm = {
  title: 'پیش‌پرداخت',
  prepayment: true,
  amountKind: 'percentage',
  amount: 30,
  resolvedAmount: 49776000,
  methods: ['cash'],
  dueBasis: 'after-approval',
  dueDate: null,
  dueDays: 3,
  deliveryNumber: null,
  dueOn: '2026-12-13',
};

const OBLIGATION: AppObligation = {
  id: 'o1',
  termTitle: 'پیش‌پرداخت',
  kind: 'firm',
  amount: 49776000,
  dueDate: '2026-12-13',
  methods: ['cash'],
  state: 'active',
  outReason: null,
  outAt: null,
  invoice: null,
  outInvoice: null,
  settled: 0,
  released: 0,
  stillOwed: 49776000,
  settlements: [],
};

describe('the settlement vocabulary', () => {
  it('names the payment methods, amount kinds and due bases as the contract pins them', () => {
    expect(METHOD_LABELS).toEqual({
      cash: 'نقد/واریز',
      cheque: 'چک',
      credit: 'اعتبار حساب مشتری',
      goods: 'تسویه کالایی',
    });
    expect(AMOUNT_KIND_LABELS).toEqual({
      fixed: 'مبلغ ثابت',
      percentage: 'درصد',
      remainder: 'الباقی',
    });
    expect(DUE_BASIS_LABELS).toEqual({
      date: 'تاریخ ثابت',
      'after-approval': 'پس از تأیید',
      'after-delivery': 'پس از تحویل',
      'after-invoice': 'پس از فاکتور تحویل',
    });
  });

  it('writes the methods in the contract’s order, whatever order they come in', () => {
    expect(methodsText(['goods', 'cash', 'cheque'])).toBe('نقد/واریز، چک، تسویه کالایی');
  });

  it.each([
    [{ amountKind: 'fixed', amount: 50000000, resolvedAmount: 50000000 }, '۵۰٬۰۰۰٬۰۰۰'],
    [{ amountKind: 'percentage', amount: 30, resolvedAmount: 49776000 }, '۳۰ درصد: ۴۹٬۷۷۶٬۰۰۰'],
    [{ amountKind: 'remainder', amount: null, resolvedAmount: 116144000 }, 'الباقی: ۱۱۶٬۱۴۴٬۰۰۰'],
  ] as const)('writes a term’s amount with what it resolves to (%o)', (amount, shown) => {
    expect(termAmountText({ ...TERM, ...amount })).toBe(shown);
  });

  it.each([
    [{ dueBasis: 'date', dueDate: '2026-12-11', dueDays: null }, '۱۴۰۵/۰۹/۲۰'],
    [{ dueBasis: 'after-approval', dueDays: 3 }, '۳ روز پس از تأیید'],
    [{ dueBasis: 'after-delivery', dueDays: 10, deliveryNumber: 2 }, '۱۰ روز پس از تحویل 2'],
    [{ dueBasis: 'after-invoice', dueDays: 30, deliveryNumber: 1 }, '۳۰ روز پس از فاکتور تحویل 1'],
  ] as const)('writes a term’s due basis (%o)', (basis, shown) => {
    expect(termDueText({ ...TERM, ...basis })).toBe(shown);
  });

  it('says whether the terms are complete, incomplete or not registered', () => {
    expect(termsStateText(null)).toBe('ثبت نشده');
    const terms = { terms: [TERM], total: 49776000, finalAmount: 165920000, complete: false };
    expect(termsStateText(terms)).toBe('ناقص');
    expect(termsStateText({ ...terms, complete: true })).toBe('کامل');
  });

  it('writes the terms’ sum against the final amount', () => {
    expect(
      termsSumText({ terms: [TERM], total: 49776000, finalAmount: 165920000, complete: false }),
    ).toBe('۴۹٬۷۷۶٬۰۰۰ از ۱۶۵٬۹۲۰٬۰۰۰');
  });

  it('names an obligation’s kind', () => {
    expect(obligationKindText(OBLIGATION)).toBe('قطعی');
    expect(obligationKindText({ ...OBLIGATION, kind: 'forecast' })).toBe('پیش‌بینی');
  });

  it.each([
    ['terms-changed', 'خارج از محاسبه — شرایط تسویه تغییر کرد'],
    ['delivery-date-changed', 'خارج از محاسبه — تاریخ تحویل تغییر کرد'],
    ['stepped-back', 'خارج از محاسبه — برگشت به در انتظار تأیید'],
    ['voided', 'خارج از محاسبه — باطل'],
    ['closed', 'خارج از محاسبه — مختومه'],
    ['return-undone', 'خارج از محاسبه — برگشت تصمیم مرجوعی'],
  ] as const)('says an obligation taken out by %s is out, and why', (outReason, shown) => {
    expect(
      obligationStateText({ ...OBLIGATION, state: 'out', outReason, outAt: '2026-12-14T06:30Z' }),
    ).toBe(shown);
  });

  it('says a forecast a conversion shrank is out, naming the invoice', () => {
    expect(
      obligationStateText({
        ...OBLIGATION,
        state: 'out',
        outReason: 'converted',
        outAt: '2026-12-24T06:30Z',
        outInvoice: { reference: 'inv-10347', number: '10347' },
      }),
    ).toBe('خارج از محاسبه — تبدیل به قطعی، فاکتور 10347');
  });

  it('says a conversion undone took its obligations out', () => {
    expect(
      obligationStateText({
        ...OBLIGATION,
        state: 'out',
        outReason: 'conversion-undone',
        outAt: '2026-12-24T06:30Z',
      }),
    ).toBe('خارج از محاسبه — برگشت تبدیل');
  });

  it('says an active obligation is active', () => {
    expect(obligationStateText(OBLIGATION)).toBe('فعال');
  });
});

describe('obligationTitle', () => {
  it('is the term’s own, for one no invoice made', () => {
    expect(obligationTitle(OBLIGATION)).toBe('پیش‌پرداخت');
    expect(
      obligationTitle({ ...OBLIGATION, kind: 'forecast', termTitle: 'پیش‌بینی مرجوعی 7811' }),
    ).toBe('پیش‌بینی مرجوعی 7811');
  });

  it('adds the invoice a firm one came from, by its reference once Nosa lost it', () => {
    const instalment: AppObligation = { ...OBLIGATION, termTitle: 'قسط 1' };

    expect(
      obligationTitle({ ...instalment, invoice: { reference: 'inv-10347', number: '10347' } }),
    ).toBe('قسط 1 فاکتور 10347');
    expect(
      obligationTitle({ ...instalment, invoice: { reference: 'inv-10301', number: null } }),
    ).toBe('قسط 1 فاکتور inv-10301');
  });
});
