import { HttpErrorResponse } from '@angular/common/http';

import { PROBLEM, ProblemDetails, toProblemDetails } from '../../core/http/problem-details';
import { formatPersianNumber, toPersianDigits } from '../../core/i18n/persian-numerals';

const ACCESS_DENIED = 'شما اجازهٔ انجام این عملیات را ندارید.';
const UNREACHABLE = 'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.';
const UNEXPECTED = 'خطایی غیرمنتظره رخ داد. دوباره تلاش کنید.';
const ALREADY_STARTED = 'برنامه ای که شروع شده قابل ویرایش یا لغو نیست.';

/**
 * What the program dialog's alert says for a refused save. No refusal belongs to one field: the
 * form checks what a field alone can get wrong before it sends.
 */
export function mapShiftProgramError(error: unknown): string {
  return mapSaveError(error, 'این برنامه شیفت دیگر وجود ندارد. صفحه را تازه‌سازی کنید.');
}

/** What the correction dialog's alert says for a refused save. */
export function mapCorrectShiftDayError(error: unknown): string {
  return mapSaveError(error, 'این روز دیگر در برنامه شیفت نیست. صفحه را تازه‌سازی کنید.');
}

/** What the cancellation's dialog says when the API refuses it. */
export function mapCancelShiftProgramError(error: unknown): string {
  if (isForbidden(error)) {
    return ACCESS_DENIED;
  }
  switch (toProblemDetails(error)?.type) {
    case PROBLEM.shiftProgramAlreadyStarted:
      return ALREADY_STARTED;
    case PROBLEM.entityNotFound:
      return 'این برنامه شیفت پیش‌تر لغو شده است. صفحه را تازه‌سازی کنید.';
    default:
      return 'لغو برنامه شیفت ممکن نشد. دوباره تلاش کنید.';
  }
}

function mapSaveError(error: unknown, gone: string): string {
  if (isForbidden(error)) {
    return ACCESS_DENIED;
  }
  const problem = toProblemDetails(error);
  switch (problem?.type) {
    case undefined:
      return UNREACHABLE;
    case PROBLEM.shiftProgramStartsTooEarly:
      return 'برنامه جدید نمی تواند پیش از پایان شیفت در جریان شروع شود.';
    case PROBLEM.shiftsOverlap:
      return `شیفت های «${problem?.first}» و «${problem?.second}» روز ${dayText(problem)} روی هم افتاده اند.`;
    case PROBLEM.shiftOutsideDay:
      return `شیفت «${problem?.shift}» از پایان روز می گذرد.`;
    case PROBLEM.shiftProgramAlreadyStarted:
      return ALREADY_STARTED;
    case PROBLEM.currentShiftCannotBeCorrected:
      return 'شیفت در جریان تا پایان آن قابل اصلاح نیست.';
    case PROBLEM.entityNotFound:
    case PROBLEM.shiftDayNotFound:
      return gone;
    default:
      return UNEXPECTED;
  }
}

/** The cycle day's number, or a corrected day's date. */
function dayText(problem: ProblemDetails | undefined): string {
  return problem?.dayIndex === undefined
    ? toPersianDigits(problem?.date ?? '')
    : formatPersianNumber(problem.dayIndex);
}

function isForbidden(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 403;
}
