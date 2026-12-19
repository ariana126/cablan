import { HttpErrorResponse } from '@angular/common/http';

import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';
import { PmItemRefusal } from '../../core/maintenance/pm-schedule-gateway';

/** The API's limit on one item's notes (`PmItemToRecordDto`); the field stops typing there. */
export const NOTES_MAX_LENGTH = 2000;

/**
 * Why a group recording (issue #161) got no per-item answer:
 * - `unanswered` — no answer, or the server failed: something may have been recorded, so the same
 *   submission is offered again («ارسال دوباره»), which never records an item twice;
 * - `refused` — the API refused the whole submission: nothing recorded, the alert says why.
 */
export type PmSubmissionFailure =
  | { readonly kind: 'unanswered'; readonly message: string; readonly detail: string }
  | { readonly kind: 'refused'; readonly message: string };

/** Branches on `type`, never on `detail`; 403 by status (the contract's 403 has no `type`). */
export function pmSubmissionFailureOf(error: unknown, equipmentName: string): PmSubmissionFailure {
  if (!(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500) {
    return {
      kind: 'unanswered',
      message: 'پاسخ ثبت از سرور نرسید.',
      detail:
        'ممکن است برخی کارها ثبت شده باشند. «ارسال دوباره» بی‌خطر است: همین ثبت دوباره فرستاده می‌شود و هیچ کاری دو بار ثبت نمی‌شود.',
    };
  }
  if (error.status === 403) {
    return { kind: 'refused', message: 'شما اجازهٔ ثبت انجام کارهای PM را ندارید.' };
  }
  switch (toProblemDetails(error)?.type) {
    case PROBLEM.pmSubmissionMismatch:
      return {
        kind: 'refused',
        message: 'این ثبت پیش از این برای تجهیز یا ثبت کنندهٔ دیگری فرستاده شده است.',
      };
    case PROBLEM.entityNotFound:
      return { kind: 'refused', message: `«${equipmentName}» دیگر وجود ندارد.` };
    case PROBLEM.validationError:
      return {
        kind: 'refused',
        message: 'ثبت پذیرفته نشد؛ کارهای انتخاب‌شده، توضیحات یا ساعت کارکرد آن‌ها را بررسی کنید.',
      };
    default:
      return { kind: 'refused', message: 'خطایی غیرمنتظره رخ داد. دوباره تلاش کنید.' };
  }
}

/** Why one item of a group recording was refused, in the recorder's words. */
export function pmRefusalReason(
  refusal: PmItemRefusal,
  activityName: string,
  equipmentName: string,
): string {
  switch (refusal) {
    case 'pm-plan-item-deactivated':
      return `«${activityName}» در برنامهٔ «${equipmentName}» فعال نیست.`;
    case 'pm-plan-item-not-found':
      return `این کار دیگر در برنامهٔ «${equipmentName}» نیست.`;
    case 'equipment-retired':
      return `«${equipmentName}» کنار گذاشته شده است؛ ثبت انجام ممکن نیست.`;
    case 'pm-occurrence-already-recorded':
      return 'انجام این موعد پیش‌تر ثبت شده است.';
    default:
      return 'ثبت این کار پذیرفته نشد.';
  }
}
