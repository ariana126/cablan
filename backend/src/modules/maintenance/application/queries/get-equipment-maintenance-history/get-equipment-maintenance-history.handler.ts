import { ShiftCalendarReader, ShiftRef } from '@framework/application';
import { InvalidPmHistoryRange } from '@maintenance/application/exceptions/invalid-pm-history-range.exception';
import { byPersianName } from '@maintenance/application/service/persian-order';
import {
  PmPlanReader,
  ReadablePmPlanItem,
} from '@maintenance/application/service/pm-plan-reader';
import { MaintenanceExecution } from '@maintenance/domain/maintenance-execution.aggregate';
import { EquipmentRepository } from '@maintenance/domain/service/equipment.repository';
import { MaintenanceExecutionRepository } from '@maintenance/domain/service/maintenance-execution.repository';
import { CalendarDate } from '@maintenance/domain/value/calendar-date.vo';
import { CalendarDateRange } from '@maintenance/domain/value/calendar-date-range.vo';
import { calendarDateFromJalaliText } from '@maintenance/domain/value/jalali-date-text';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { GetEquipmentMaintenanceHistoryQuery } from './get-equipment-maintenance-history.query';
import { MaintenanceHistoryEntryReadModel } from './maintenance-history-entry.read-model';
import {
  dueDateSpan,
  keepsDueDate,
  keepsJob,
  PmHistorySelection,
} from './pm-history-selection';

/** An entry and the day the history places it on. */
interface DatedEntry {
  readonly entry: MaintenanceHistoryEntryReadModel;
  /** A job's Tehran performed day; a missed occurrence's due date. */
  readonly day: CalendarDate;
  /** When a job was performed; `null` for a missed occurrence. */
  readonly performedAt: Date | null;
}

/**
 * One piece of equipment's PM history (issue #114): every job done on it,
 * plus every occurrence that is `missed` today — not done by the time its
 * next due date came — each separately. Deactivated items and retired
 * equipment are included, judged as their history stands
 * (`Equipment.occurrencesOf`): no due date after a deactivation day, and
 * none inside a service gap (the days a retired equipment was out of
 * service), while one due before a retirement — its retirement day
 * included — still turns missed by the schedule's next due date. `due`,
 * `overdue` and `upcoming` occurrences never appear.
 *
 * Newest first by the history date — a job's Tehran performed day, a missed
 * occurrence's due date; on one day, jobs before missed occurrences, jobs
 * by the time performed, newest first; then by activity name.
 *
 * A selection (`PmHistorySelection`) keeps the jobs performed in it, filtered
 * here, and the missed occurrences due on its days, computed for the span of
 * those days alone (`occurrencesMissedIn`). Shifts are resolved by the
 * factory's calendar; a free range given with shifts, or starting after it
 * ends, is `InvalidPmHistoryRange`.
 *
 * The activity's specialty is the catalog's current one, not a snapshot: it
 * cannot change once a PM plan holds the activity, so it is also the
 * specialty a job was done under — and an activity registered before
 * specialties existed shows the one assigned since.
 */
@QueryHandler(GetEquipmentMaintenanceHistoryQuery)
export class GetEquipmentMaintenanceHistoryHandler implements IQueryHandler<GetEquipmentMaintenanceHistoryQuery> {
  constructor(
    private readonly equipmentRepository: EquipmentRepository,
    private readonly executionRepository: MaintenanceExecutionRepository,
    private readonly planReader: PmPlanReader,
    private readonly calendar: ShiftCalendarReader,
  ) {}

  async execute(
    query: GetEquipmentMaintenanceHistoryQuery,
  ): Promise<MaintenanceHistoryEntryReadModel[]> {
    const selection = await this.selectionOf(query);
    const equipment = await this.equipmentRepository.get(query.equipmentId);
    const executions = await this.executionRepository.forEquipment(
      equipment.id,
    );
    const [readable] = await this.planReader.readWithHistory(
      [equipment],
      () => true,
      () => Promise.resolve(executions),
    );
    const planItems = readable?.planItems ?? [];
    const today = this.planReader.today();
    const entries = [
      ...executions
        .filter(
          (execution) =>
            !selection || keepsJob(selection, execution.performedAt()),
        )
        .map((execution) => executed(execution, planItems)),
      ...planItems.flatMap((planItem) => missedIn(planItem, selection, today)),
    ];
    return entries.toSorted(newestFirst).map(({ entry }) => entry);
  }

  private async selectionOf({
    shifts,
    range,
  }: GetEquipmentMaintenanceHistoryQuery): Promise<PmHistorySelection | null> {
    if (shifts && range) {
      throw InvalidPmHistoryRange.shiftsWithRange();
    }
    if (shifts) {
      return {
        kind: 'windows',
        windows: shifts.length > 0 ? await this.calendar.windowsOf(shifts) : [],
        dueDates: datesOf(shifts),
      };
    }
    if (!range) return null;
    const { from, to } = range;
    if (from > to) {
      throw InvalidPmHistoryRange.startingAfterEnd(from, to);
    }
    return {
      kind: 'range',
      from,
      to,
      days: CalendarDateRange.between(
        CalendarDate.inTehranOf(from),
        CalendarDate.inTehranOf(to),
      ),
    };
  }
}

/**
 * The distinct calendar dates the shifts are dated with. One that names no
 * date a due date could fall on gives none.
 */
function datesOf(shifts: readonly ShiftRef[]): CalendarDate[] {
  return [...new Set(shifts.map(({ date }) => date))]
    .map((date) => calendarDateFromJalaliText(date))
    .filter((date) => date !== null);
}

function executed(
  execution: MaintenanceExecution,
  planItems: readonly ReadablePmPlanItem[],
): DatedEntry {
  const planItem = planItems.find(({ item }) =>
    item.id.equals(execution.planItemId()),
  );
  return {
    entry: MaintenanceHistoryEntryReadModel.executed(
      execution,
      planItem?.activitySpecialty ?? null,
    ),
    day: execution.performedOn(),
    performedAt: execution.performedAt(),
  };
}

function missedIn(
  planItem: ReadablePmPlanItem,
  selection: PmHistorySelection | null,
  today: CalendarDate,
): DatedEntry[] {
  const span = selection && dueDateSpan(selection);
  if (selection && !span) return [];
  return planItem.occurrences
    .occurrencesMissedIn(span, today)
    .filter(({ dueDate }) => !selection || keepsDueDate(selection, dueDate))
    .map((occurrence) => ({
      entry: MaintenanceHistoryEntryReadModel.missed(planItem, occurrence),
      day: occurrence.dueDate,
      performedAt: null,
    }));
}

function newestFirst(left: DatedEntry, right: DatedEntry): number {
  return (
    left.day.daysUntil(right.day) ||
    performedNewestFirst(left.performedAt, right.performedAt) ||
    byPersianName(left.entry.activityName, right.entry.activityName)
  );
}

/** Jobs before missed occurrences, jobs newest first. */
function performedNewestFirst(left: Date | null, right: Date | null): number {
  if (left && right) {
    return right.getTime() - left.getTime();
  }
  return (left ? -1 : 0) + (right ? 1 : 0);
}
