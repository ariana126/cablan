import { ExceptionMapper, ProblemDetail } from '@framework/infrastructure';
import { HttpStatus } from '@nestjs/common';
import {
  CurrentShiftCannotBeCorrected,
  ShiftDayNotFound,
  ShiftProgramStartsTooEarly,
} from '@shift-scheduling/application/exceptions';
import { ShiftOutsideDay } from '@shift-scheduling/domain/exceptions/shift-outside-day.exception';
import { ShiftProgramAlreadyStarted } from '@shift-scheduling/domain/exceptions/shift-program-already-started.exception';
import { ShiftsOverlap } from '@shift-scheduling/domain/exceptions/shifts-overlap.exception';
import { ShiftDayReference } from '@shift-scheduling/domain/value/shift-day-reference';

/**
 * The module's problems. `shifts-overlap` and `shift-outside-day` name their
 * day by `dayIndex` (a program's cycle day, from 1) or `date` (the Jalali date
 * of a corrected day), never both.
 */
export class ShiftSchedulingExceptionMapper implements ExceptionMapper {
  canMap(exception: unknown): boolean {
    return (
      exception instanceof ShiftsOverlap ||
      exception instanceof ShiftOutsideDay ||
      exception instanceof ShiftProgramStartsTooEarly ||
      exception instanceof ShiftProgramAlreadyStarted ||
      exception instanceof CurrentShiftCannotBeCorrected ||
      exception instanceof ShiftDayNotFound
    );
  }

  toProblemDetail(exception: unknown): ProblemDetail {
    switch (true) {
      case exception instanceof ShiftsOverlap: {
        const { where, first, second } = exception;
        return problem(
          'shifts-overlap',
          'Shifts Overlap',
          HttpStatus.BAD_REQUEST,
          `شیفت های "${first}" و "${second}" روز ${dayText(where)} روی هم افتاده اند`,
          { ...where, first, second },
        );
      }

      case exception instanceof ShiftOutsideDay: {
        const { where, shift } = exception;
        return problem(
          'shift-outside-day',
          'Shift Outside Day',
          HttpStatus.BAD_REQUEST,
          `شیفت "${shift}" از پایان روز می گذرد`,
          { ...where, shift },
        );
      }

      case exception instanceof ShiftProgramStartsTooEarly: {
        return problem(
          'shift-program-starts-too-early',
          'Shift Program Starts Too Early',
          HttpStatus.CONFLICT,
          'برنامه جدید نمی تواند پیش از پایان شیفت در جریان شروع شود',
        );
      }

      case exception instanceof ShiftProgramAlreadyStarted: {
        return problem(
          'shift-program-already-started',
          'Shift Program Already Started',
          HttpStatus.CONFLICT,
          'برنامه ای که شروع شده قابل ویرایش یا لغو نیست',
          { programId: exception.programId },
        );
      }

      case exception instanceof CurrentShiftCannotBeCorrected: {
        return problem(
          'current-shift-cannot-be-corrected',
          'Current Shift Cannot Be Corrected',
          HttpStatus.CONFLICT,
          'شیفت در جریان تا پایان آن قابل اصلاح نیست',
        );
      }

      case exception instanceof ShiftDayNotFound: {
        return problem(
          'shift-day-not-found',
          'Shift Day Not Found',
          HttpStatus.NOT_FOUND,
          'برای این تاریخ برنامه شیفتی وجود ندارد',
          { date: exception.date },
        );
      }

      default: {
        throw new Error(`Unexpected exception type: ${String(exception)}`);
      }
    }
  }
}

function problem(
  type: string,
  title: string,
  status: HttpStatus,
  detail: string,
  members?: Record<string, unknown>,
): ProblemDetail {
  return new ProblemDetail(type, title, status, detail, undefined, members);
}

function dayText(where: ShiftDayReference): string {
  return 'date' in where ? where.date : String(where.dayIndex);
}
