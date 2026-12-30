import { UnitOfWork } from '@framework/application';
import { Clock, Identity } from '@framework/domain';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import {
  CurrentShiftCannotBeCorrected,
  ShiftDayNotFound,
} from '@shift-scheduling/application/exceptions';
import { SHIFT_CALENDAR_LOCK } from '@shift-scheduling/application/service/shift-calendar-lock';
import { ShiftCalendarReader } from '@shift-scheduling/application/service/shift-calendar-reader';
import {
  Segment,
  ShiftCalendar,
  ShiftDay,
} from '@shift-scheduling/domain/service/shift-calendar';
import { ShiftDayCorrectionRepository } from '@shift-scheduling/domain/service/shift-day-correction.repository';
import { ShiftDayCorrection } from '@shift-scheduling/domain/shift-day-correction.aggregate';
import { jalaliDateOf } from '@shift-scheduling/domain/tehran-time';
import { DayShifts } from '@shift-scheduling/domain/value/day-shifts.vo';
import { WallClockTime } from '@shift-scheduling/domain/value/wall-clock-time.vo';

import { CorrectShiftDayCommand } from './correct-shift-day.command';

@CommandHandler(CorrectShiftDayCommand)
export class CorrectShiftDayHandler implements ICommandHandler<
  CorrectShiftDayCommand,
  void
> {
  constructor(
    private readonly corrections: ShiftDayCorrectionRepository,
    private readonly calendarReader: ShiftCalendarReader,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: CorrectShiftDayCommand): Promise<void> {
    await this.unitOfWork.runExclusively(SHIFT_CALENDAR_LOCK, async () => {
      const calendar = await this.calendarReader.read();
      const day = dayMeant(calendar, command);
      const shifts = DayShifts.of(
        command.shifts,
        WallClockTime.inTehranOf(day.startsAt),
        { date: day.date },
      );

      const now = this.clock.now();
      const corrected = calendar.withDayCorrected(day, shifts);
      if (!isSame(calendar.segmentAt(now), corrected.segmentAt(now))) {
        throw CurrentShiftCannotBeCorrected.onDay(day.date);
      }

      await this.save(calendar, day, shifts);
    });
  }

  /** `calendar` is the one before the correction, an earlier one included. */
  private async save(
    calendar: ShiftCalendar,
    day: ShiftDay,
    shifts: DayShifts,
  ): Promise<void> {
    const before = calendar.segmentsOf(day);
    const existing = await this.corrections.findByDayStart(day.startsAt);
    if (existing) {
      existing.replace({ dayEndsAt: day.endsAt, shifts, before });
      await this.corrections.save(existing);
      return;
    }
    // Nothing to correct, as `replace()` finds for a day corrected before.
    if (calendar.hasShifts(day, shifts)) return;
    await this.corrections.save(
      ShiftDayCorrection.correct({
        id: Identity.new(),
        dayStartsAt: day.startsAt,
        dayEndsAt: day.endsAt,
        date: day.date,
        shifts,
        before,
      }),
    );
  }
}

/** The day of that date which starts at the instant given, or its first. */
function dayMeant(
  calendar: ShiftCalendar,
  { date, startsAt }: CorrectShiftDayCommand,
): ShiftDay {
  const jalaliDate = jalaliDateOf(date);
  const day = calendar
    .daysBetween(jalaliDate, jalaliDate)
    .find(
      (candidate) =>
        startsAt === null ||
        candidate.startsAt.getTime() === startsAt.getTime(),
    );
  if (!day) throw ShiftDayNotFound.on(jalaliDate);
  return day;
}

/** The running shift is the same one: its name, its start and its end. */
function isSame(before: Segment | null, after: Segment | null): boolean {
  if (before === null || after === null) return before === after;
  return (
    before.name.equals(after.name) &&
    before.startsAt.getTime() === after.startsAt.getTime() &&
    before.endsAt.getTime() === after.endsAt.getTime()
  );
}
