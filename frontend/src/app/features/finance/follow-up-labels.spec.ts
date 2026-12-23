import { describe, expect, it } from 'vitest';

import { AppFollowUp } from '../../core/finance/follow-ups-gateway';
import {
  FOLLOW_UP_KINDS,
  followUpClosing,
  followUpFilterFrom,
  followUpGroups,
  followUpKindLabel,
} from './follow-up-labels';
import { FOLLOW_UPS } from './testing/follow-ups';

const ITEMS = FOLLOW_UPS as readonly AppFollowUp[];
const EVERYTHING = { customer: '', kind: '' } as const;

describe('the follow-ups’ words', () => {
  // The contract's table, verbatim and in its order.
  it('names the twenty kinds, each with how it is closed', () => {
    expect(
      FOLLOW_UP_KINDS.map((kind) => [kind, followUpKindLabel(kind), followUpClosing(kind)]),
    ).toEqual([
      [
        'bounced-cheque',
        'چک برگشتی',
        'در حساب مشتری آن را به پرداخت‌نشده برگردانید یا در انتظار وصول بگذارید.',
      ],
      ['overdue-firm', 'تعهد قطعی سررسیدگذشته', 'با ثبت و تخصیص دریافت در حساب مشتری بسته می شود.'],
      [
        'overdue-forecast',
        'پیش‌بینی سررسیدگذشته',
        'فاکتور آن را تبدیل کنید، تاریخ تحویل را تغییر دهید یا پیش‌فاکتور را مختومه کنید.',
      ],
      ['proforma-mismatch', 'مغایرت پیش‌فاکتور', 'هشدارهای صفحه پیش‌فاکتور راه رفع آن را می گوید.'],
      ['sales-invoice-mismatch', 'مغایرت فاکتور', 'شرایط تسویه فاکتور را دوباره ثبت یا حذف کنید.'],
      [
        'receipt-mismatch',
        'مغایرت دریافت',
        'تسویه‌های این دریافت را در حساب مشتری بررسی کنید و برگردانید.',
      ],
      ['cheque-mismatch', 'مغایرت چک', 'سند را در نوسا اصلاح کنید.'],
      [
        'return-mismatch',
        'مغایرت مرجوعی',
        'تصمیم مرجوعی را در حساب مشتری برگردانید و دوباره تصمیم بگیرید.',
      ],
      ['proforma-missing', 'پیش‌فاکتور یافت نشد', 'سند را در نوسا پیگیری کنید.'],
      ['undecided-return', 'مرجوعی تعیین‌تکلیف‌نشده', 'در حساب مشتری آن را تعیین تکلیف کنید.'],
      [
        'invoice-to-convert',
        'فاکتور تبدیل‌نشده',
        'در صفحه پیش‌فاکتور، فاکتور را به تعهد قطعی تبدیل کنید.',
      ],
      ['incomplete-terms', 'شرایط تسویه ناقص', 'شرایط تسویه پیش‌فاکتور را کامل کنید.'],
      ['invoice-without-terms', 'فاکتور بدون شرایط تسویه', 'شرایط تسویه فاکتور را ثبت کنید.'],
      [
        'unallocated-receipt',
        'دریافت تخصیص‌نیافته',
        'در حساب مشتری تخصیص دهید، به اعتبار ببرید یا از فرآیند فروش خارج کنید.',
      ],
      [
        'expired-proforma',
        'پیش‌فاکتور منقضی',
        'پیش‌فاکتور تازه صادر و جایگزین کنید، یا این یکی را باطل کنید.',
      ],
      [
        'expiring-proforma',
        'پیش‌فاکتور نزدیک به پایان اعتبار',
        'تأیید مشتری را بگیرید، یا پیش‌فاکتور تازه صادر کنید.',
      ],
      [
        'bounced-cheque-awaiting',
        'چک برگشتی در انتظار وصول',
        'پس از وصول خودبه‌خود بسته می شود؛ اگر وصول نمی شود آن را به پرداخت‌نشده برگردانید.',
      ],
      ['no-detail-code', 'مشتری بدون کد تفصیلی', 'حساب تفصیلی مشتری را در نوسا تعریف کنید.'],
      [
        'no-validity-date',
        'تاریخ اعتبار ثبت‌نشده',
        'پیش‌فاکتور تازه با تاریخ اعتبار در نوسا صادر کنید.',
      ],
      ['return-before-start', 'مرجوعی فاکتور پیش از شروع', 'هنوز در کابلان قابل تعیین تکلیف نیست.'],
    ]);
  });

  it('groups the items by kind in the answer’s order, each counted and totalled', () => {
    expect(followUpGroups(ITEMS, EVERYTHING).map(({ title }) => title)).toEqual([
      'تعهد قطعی سررسیدگذشته: ۲ مورد، ۴۲٬۰۰۰٬۰۰۰ ریال',
      'مغایرت پیش‌فاکتور: ۱ مورد، —',
      'پیش‌فاکتور یافت نشد: ۱ مورد، ۴٬۰۰۰٬۰۰۰ ریال',
      'فاکتور بدون شرایط تسویه: ۱ مورد، ۱۰٬۰۰۰٬۰۰۰ ریال',
      'دریافت تخصیص‌نیافته: ۱ مورد، ۳۵٬۰۰۰٬۰۰۰ ریال',
    ]);
  });

  it('counts and totals only what the filters let through', () => {
    const titles = (customer: string, kind: '' | 'overdue-firm' | 'invoice-to-convert') =>
      followUpGroups(ITEMS, { customer, kind }).map(({ title }) => title);

    expect(titles('02/5/700', '')).toEqual([
      'تعهد قطعی سررسیدگذشته: ۱ مورد، ۱۲٬۰۰۰٬۰۰۰ ریال',
      'فاکتور بدون شرایط تسویه: ۱ مورد، ۱۰٬۰۰۰٬۰۰۰ ریال',
    ]);
    expect(titles('', 'overdue-firm')).toEqual(['تعهد قطعی سررسیدگذشته: ۲ مورد، ۴۲٬۰۰۰٬۰۰۰ ریال']);
    expect(titles('02/5/700', 'overdue-firm')).toEqual([
      'تعهد قطعی سررسیدگذشته: ۱ مورد، ۱۲٬۰۰۰٬۰۰۰ ریال',
    ]);
    expect(titles('', 'invoice-to-convert')).toEqual([]);
  });

  it('reads the filters of the address, an unknown one as absent', () => {
    expect(followUpFilterFrom({ customer: '02/1/002', kind: 'overdue-firm' }, ITEMS)).toEqual({
      customer: '02/1/002',
      kind: 'overdue-firm',
    });
    expect(followUpFilterFrom({ customer: '02/9/999', kind: 'no-such' }, ITEMS)).toEqual(
      EVERYTHING,
    );
    expect(followUpFilterFrom({}, ITEMS)).toEqual(EVERYTHING);
  });
});
