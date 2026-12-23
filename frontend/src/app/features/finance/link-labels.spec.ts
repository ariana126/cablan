import { describe, expect, it } from 'vitest';

import { AppProformaLink } from '../../core/finance/proformas-gateway';
import {
  blockedEndings,
  candidateRefusal,
  endingOutcome,
  LINK_TITLES,
  linkRelation,
  releasedText,
  TARGET_LABELS,
  unlinkTitle,
} from './link-labels';
import { AN_ENDING, CANDIDATE } from './testing/proforma-link';

const LINK: AppProformaLink = {
  kind: 'replacement',
  reference: 'r0',
  number: '1405090801',
  status: 'void',
  holder: 'r1',
  holderVersion: 3,
  reason: 'تغییر سایز کابل',
  by: 'فرهادی',
  at: '2026-12-31T05:30:00.000Z',
};

describe('the words of a pro-forma’s links (finance area 7b)', () => {
  it('titles the two dialogs as their buttons, each with its own name for the other pro-forma', () => {
    expect(LINK_TITLES).toEqual({ replacement: 'ثبت جایگزینی', 'add-on': 'ثبت الحاقیه' });
    expect(TARGET_LABELS).toEqual({ replacement: 'پیش‌فاکتور قبلی', 'add-on': 'پیش‌فاکتور اصلی' });
  });

  it.each([
    ['replacement', 'to', 'جایگزین پیش‌فاکتور'],
    ['add-on', 'to', 'الحاقیه پیش‌فاکتور'],
    ['replacement', 'from', 'جایگزین‌شده با'],
    ['add-on', 'from', 'دارای الحاقیه'],
  ] as const)('says what a %s is, seen from its %s side', (kind, side, relation) => {
    expect(linkRelation(kind, side)).toBe(relation);
  });

  it('names a removal by the other pro-forma’s number, else its reference', () => {
    expect(unlinkTitle(LINK)).toBe('حذف پیوند 1405090801');
    expect(unlinkTitle({ ...LINK, number: null })).toBe('حذف پیوند r0');
  });

  it('says what recording a replacement does to the old one', () => {
    const { replacement } = CANDIDATE;
    expect(endingOutcome(CANDIDATE)).toBe('با ثبت، پیش‌فاکتور 1405090801 مختومه می شود.');
    expect(endingOutcome({ ...CANDIDATE, replacement: { ...replacement, endsAs: 'void' } })).toBe(
      'با ثبت، پیش‌فاکتور 1405090801 باطل می شود.',
    );
    expect(
      endingOutcome({
        ...CANDIDATE,
        status: 'void',
        replacement: { endsAs: null, ending: null, refusal: null },
      }),
    ).toBe('پیش‌فاکتور 1405090801 از پیش باطل است و تغییری نمی کند.');
  });

  it.each([
    ['already-replaced', 'پیش‌فاکتور قبلی از پیش جایگزین شده است.'],
    ['circular', 'این دو پیش‌فاکتور از قبل به هم پیوند دارند.'],
  ] as const)('says why one can’t be replaced (%s)', (refusal, message) => {
    const candidate = { ...CANDIDATE, replacement: { ...CANDIDATE.replacement, refusal } };
    expect(candidateRefusal('replacement', candidate)).toBe(message);
    expect(candidateRefusal('add-on', candidate)).toBeNull();
  });

  it('says why one can’t be replaced while its ending is blocked', () => {
    const ending = {
      blockedBy: 'unconverted-invoice',
      released: 0,
      toCredit: 0,
      rows: [],
    } as const;
    const candidate = { ...CANDIDATE, replacement: { ...CANDIDATE.replacement, ending } };
    expect(candidateRefusal('replacement', candidate)).toBe(
      'ابتدا فاکتورهای این پیش‌فاکتور را تبدیل کنید.',
    );
    expect(candidateRefusal('add-on', candidate)).toBeNull();
  });

  it.each([
    ['void', 'برای پیش‌فاکتور باطل الحاقیه ثبت نمی شود.'],
    ['circular', 'این دو پیش‌فاکتور از قبل به هم پیوند دارند.'],
  ] as const)('says why one can’t get an add-on (%s)', (refusal, message) => {
    const candidate = { ...CANDIDATE, addOn: { refusal } };
    expect(candidateRefusal('add-on', candidate)).toBe(message);
    expect(candidateRefusal('replacement', candidate)).toBeNull();
  });

  it('says a blocked void and close once when the same thing blocks both', () => {
    const blocked = (
      blockedBy: 'unconverted-invoice' | 'converted-invoices' | 'no-detail-code',
    ) => ({
      ...AN_ENDING,
      blockedBy,
    });

    expect(blockedEndings({ void: null, close: null })).toEqual([]);
    expect(blockedEndings({ void: AN_ENDING, close: AN_ENDING })).toEqual([]);
    expect(
      blockedEndings({
        void: blocked('unconverted-invoice'),
        close: blocked('unconverted-invoice'),
      }),
    ).toEqual([
      { moves: 'ابطال و مختومه کردن', reason: 'ابتدا فاکتورهای این پیش‌فاکتور را تبدیل کنید.' },
    ]);
    expect(
      blockedEndings({ void: blocked('converted-invoices'), close: blocked('no-detail-code') }),
    ).toEqual([
      {
        moves: 'ابطال',
        reason: 'این پیش‌فاکتور فاکتور تبدیل‌شده دارد؛ ابتدا تبدیل‌ها را برگردانید.',
      },
      {
        moves: 'مختومه کردن',
        reason: 'این پیش‌فاکتور مشتری مشخصی ندارد؛ ابتدا کد تفصیلی آن را در نوسا اصلاح کنید.',
      },
    ]);
  });

  it('says what a close released of an obligation', () => {
    expect(releasedText(24000000)).toBe('آزادشده با مختومه شدن: ۲۴٬۰۰۰٬۰۰۰');
  });
});
