import {
  AppEnding,
  AppEndingBlocker,
  AppLinkCandidate,
  AppLinkKind,
  AppProformaDetail,
  AppProformaRef,
} from '../../core/finance/proformas-gateway';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';

/**
 * Finance area 7b's words (design `2026-12-22-finance-agreement-changes-design.md` §5; the pinned
 * contract's "UI names" in its plan): what stops a void or a close, what an ending does, and the
 * links between pro-formas. They are read verbatim, so a change here is a change of that contract.
 * Pro-forma numbers are identifiers (Latin digits), amounts Persian digits. Imports nothing of its
 * neighbours, so any of them may use it.
 */
export const ENDING_BLOCK_REASONS: Readonly<Record<AppEndingBlocker, string>> = {
  'converted-invoices': 'این پیش‌فاکتور فاکتور تبدیل‌شده دارد؛ ابتدا تبدیل‌ها را برگردانید.',
  'unconverted-invoice': 'ابتدا فاکتورهای این پیش‌فاکتور را تبدیل کنید.',
  'other-account': 'این پیش‌فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را برگردانید.',
  'bounced-cheque':
    'چک برگشتی این پیش‌فاکتور هنوز وصول نشده است؛ ابتدا آن را به پرداخت‌نشده برگردانید.',
  'no-detail-code': 'این پیش‌فاکتور مشتری مشخصی ندارد؛ ابتدا کد تفصیلی آن را در نوسا اصلاح کنید.',
};

/** The move or moves something blocks, and what must be done first. */
export interface BlockedEnding {
  readonly moves: string;
  readonly reason: string;
}

/** Why «ابطال» and «مختومه کردن» have no button; said once when one thing blocks both. */
export function blockedEndings(endings: AppProformaDetail['endings']): readonly BlockedEnding[] {
  const reasonOf = (ending: AppEnding | null) =>
    ending?.blockedBy ? ENDING_BLOCK_REASONS[ending.blockedBy] : null;
  const voiding = reasonOf(endings.void);
  const closing = reasonOf(endings.close);
  if (voiding !== null && voiding === closing) {
    return [{ moves: 'ابطال و مختومه کردن', reason: voiding }];
  }
  return [
    ...(voiding === null ? [] : [{ moves: 'ابطال', reason: voiding }]),
    ...(closing === null ? [] : [{ moves: 'مختومه کردن', reason: closing }]),
  ];
}

/** Each link's button on the page, and its dialog's title. */
export const LINK_TITLES: Readonly<Record<AppLinkKind, string>> = {
  replacement: 'ثبت جایگزینی',
  'add-on': 'ثبت الحاقیه',
};

/** What each dialog calls the other pro-forma. */
export const TARGET_LABELS: Readonly<Record<AppLinkKind, string>> = {
  replacement: 'پیش‌فاکتور قبلی',
  'add-on': 'پیش‌فاکتور اصلی',
};

/** Which side of a link a page is: linked `to` an old pro-forma, or linked `from` a new one. */
export type LinkSide = 'to' | 'from';

const RELATIONS: Readonly<Record<LinkSide, Readonly<Record<AppLinkKind, string>>>> = {
  to: { replacement: 'جایگزین پیش‌فاکتور', 'add-on': 'الحاقیه پیش‌فاکتور' },
  from: { replacement: 'جایگزین‌شده با', 'add-on': 'دارای الحاقیه' },
};

/** What comes before the other pro-forma's number in «پیوندها». */
export function linkRelation(kind: AppLinkKind, side: LinkSide): string {
  return RELATIONS[side][kind];
}

/** A pro-forma inside a sentence or a name: its number, else (Nosa lost it) its reference. */
export function proformaName({ number, reference }: AppProformaRef): string {
  return number ?? reference;
}

/** «حذف پیوند 1405090801» — the removal's button and its dialog's title. */
export function unlinkTitle(link: AppProformaRef): string {
  return `حذف پیوند ${proformaName(link)}`;
}

const STATUS_WORDS = { void: 'باطل', closed: 'مختومه' } as const;

/** What recording a replacement does to the chosen one, which may be void or closed already. */
export function endingOutcome({ number, status, replacement }: AppLinkCandidate): string {
  if (replacement.endsAs !== null) {
    return `با ثبت، پیش‌فاکتور ${number} ${STATUS_WORDS[replacement.endsAs]} می شود.`;
  }
  const already = status === 'void' ? STATUS_WORDS.void : STATUS_WORDS.closed;
  return `پیش‌فاکتور ${number} از پیش ${already} است و تغییری نمی کند.`;
}

/** Why a pro-forma can't be chosen, by the API's own word for it. */
export const CANDIDATE_REFUSALS = {
  'already-replaced': 'پیش‌فاکتور قبلی از پیش جایگزین شده است.',
  circular: 'این دو پیش‌فاکتور از قبل به هم پیوند دارند.',
  void: 'برای پیش‌فاکتور باطل الحاقیه ثبت نمی شود.',
} as const;

/** Why this one can't be chosen, `null` when it can; a blocked ending refuses a replacement too. */
export function candidateRefusal(
  kind: AppLinkKind,
  { replacement, addOn }: AppLinkCandidate,
): string | null {
  if (kind === 'add-on') {
    return addOn.refusal === null ? null : CANDIDATE_REFUSALS[addOn.refusal];
  }
  if (replacement.refusal !== null) {
    return CANDIDATE_REFUSALS[replacement.refusal];
  }
  const blockedBy = replacement.ending?.blockedBy ?? null;
  return blockedBy === null ? null : ENDING_BLOCK_REASONS[blockedBy];
}

/** Why an obligation still owes less than its amount less what settled it. */
export function releasedText(released: number): string {
  return `آزادشده با مختومه شدن: ${formatPersianNumber(released)}`;
}
