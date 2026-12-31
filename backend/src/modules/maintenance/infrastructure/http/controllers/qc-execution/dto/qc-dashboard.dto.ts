import { SHIFT_PRESETS, type ShiftPreset } from '@framework/application';
import { MaintenanceShiftFilterDto } from '@maintenance/infrastructure/http/shift-filter.dto';
import { ApiProperty } from '@nestjs/swagger';

// Response documentation only: the controller returns the read model
// (`QcDashboardReadModel`), whose shape these classes describe — the pinned
// contract of docs/superpowers/plans/2026-12-06-inspection-monitoring-dashboard.md.
// Instants are ISO strings, durations whole minutes.

const ID = '550e8400-e29b-41d4-a716-446655440000';
const INSTANT = '2026-09-23T04:30:00.000Z';

export class QcDashboardSummary {
  /** Listed equipment with at least one visit in the range. */
  @ApiProperty({ example: 3 })
  equipmentWithVisitsCount: number;

  @ApiProperty({ example: 12 })
  visitCount: number;

  /** QC records in the range. */
  @ApiProperty({ example: 20 })
  activityCount: number;

  @ApiProperty({ example: 2 })
  inspectorCount: number;
}

export class QcDashboardActivity {
  @ApiProperty({ example: ID })
  activityId: string;

  /** Its current name. */
  @ApiProperty({ example: 'بازرسی ابعادی' })
  activityName: string;

  /** Its records on this equipment in the range. */
  @ApiProperty({ example: 3 })
  count: number;

  @ApiProperty({ type: String, nullable: true, example: INSTANT })
  lastPerformedAt: string | null;

  /** Between consecutive records of this activity on this equipment in one stretch, rounded; null when no stretch holds two. */
  @ApiProperty({ type: Number, nullable: true, example: 120 })
  averageIntervalMinutes: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 180 })
  maxIntervalMinutes: number | null;
}

export class QcDashboardEquipment {
  @ApiProperty({ example: ID })
  equipmentId: string;

  /** Its current name. */
  @ApiProperty({ example: 'اکسترودر 1' })
  equipmentName: string;

  @ApiProperty({ example: false })
  retired: boolean;

  @ApiProperty({ example: 3 })
  visitCount: number;

  /** Its records in the range. */
  @ApiProperty({ example: 4 })
  activityCount: number;

  /** null with no visit in the range («بدون ثبت در این بازه»). */
  @ApiProperty({ type: String, nullable: true, example: INSTANT })
  lastVisitAt: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'نیکروش' })
  lastInspectorName: string | null;

  /** From the last visit to the range's end. */
  @ApiProperty({ type: Number, nullable: true, example: 720 })
  minutesSinceLastVisit: number | null;

  /** Between consecutive visits in one stretch, rounded; null when no stretch holds two. */
  @ApiProperty({ type: Number, nullable: true, example: 180 })
  averageIntervalMinutes: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 240 })
  maxIntervalMinutes: number | null;

  /** Assigned now and recorded in the range — only the filtered one with an activity filter —, by name. */
  @ApiProperty({ type: QcDashboardActivity, isArray: true })
  activities: QcDashboardActivity[];
}

export class QcDashboardInspector {
  @ApiProperty({ example: ID })
  performedById: string;

  /** As in their latest record. */
  @ApiProperty({ example: 'نیکروش' })
  performedByName: string;

  /** Distinct equipment visited. */
  @ApiProperty({ example: 2 })
  equipmentCount: number;

  @ApiProperty({ example: 5 })
  visitCount: number;

  @ApiProperty({ example: 8 })
  activityCount: number;

  @ApiProperty({ example: INSTANT })
  firstVisitAt: string;

  @ApiProperty({ example: INSTANT })
  lastVisitAt: string;
}

export class QcDashboardVisitExecution {
  @ApiProperty({ example: ID })
  executionId: string;

  @ApiProperty({ example: ID })
  activityId: string;

  @ApiProperty({ example: 'بازرسی ابعادی' })
  activityName: string;

  @ApiProperty({ type: String, nullable: true, example: 'خراش جزئی روی روکش' })
  notes: string | null;
}

export class QcDashboardVisit {
  /** The submission id, or the record's own id when it was made on its own. */
  @ApiProperty({ example: ID })
  visitId: string;

  @ApiProperty({ example: ID })
  equipmentId: string;

  @ApiProperty({ example: 'اکسترودر 1' })
  equipmentName: string;

  @ApiProperty({ example: ID })
  performedById: string;

  @ApiProperty({ example: 'نیکروش' })
  performedByName: string;

  /** Its earliest record. */
  @ApiProperty({ example: INSTANT })
  performedAt: string;

  @ApiProperty({ example: 'TR-100' })
  trackingNumber: string;

  /** Since the previous visit of the same equipment in the same stretch; null for the first in each. */
  @ApiProperty({ type: Number, nullable: true, example: 120 })
  minutesSincePreviousVisit: number | null;

  /** Since the same inspector's previous visit, on any equipment, in the same stretch; null for their first in each. */
  @ApiProperty({ type: Number, nullable: true, example: 45 })
  minutesSinceInspectorsPreviousVisit: number | null;

  /** The visit's records in the range, by activity name. */
  @ApiProperty({ type: QcDashboardVisitExecution, isArray: true })
  executions: QcDashboardVisitExecution[];
}

export class QcDashboardIssue {
  @ApiProperty({ example: ID })
  executionId: string;

  @ApiProperty({ example: ID })
  equipmentId: string;

  /** Its current name. */
  @ApiProperty({ example: 'اکسترودر 1' })
  equipmentName: string;

  @ApiProperty({ example: ID })
  activityId: string;

  /** Its current name. */
  @ApiProperty({ example: 'بازرسی ابعادی' })
  activityName: string;

  @ApiProperty({ example: ID })
  performedById: string;

  /** As recorded. */
  @ApiProperty({ example: 'نیکروش' })
  performedByName: string;

  @ApiProperty({ example: INSTANT })
  performedAt: string;

  @ApiProperty({ example: 'TR-100' })
  trackingNumber: string;

  /** What the issue is. */
  @ApiProperty({ example: 'خراش جزئی روی روکش' })
  notes: string;
}

export class QcDashboard {
  /** Where the selection starts; `to` when it holds nothing. */
  @ApiProperty({ example: '2026-09-22T16:30:00.000Z' })
  from: string;

  /** What the figures are measured to. */
  @ApiProperty({ example: '2026-09-23T16:30:00.000Z' })
  to: string;

  /** The preset used, asked for or by default; null otherwise. */
  @ApiProperty({
    enum: SHIFT_PRESETS,
    nullable: true,
    example: 'previous-day',
  })
  preset: ShiftPreset | null;

  /** The shifts sent or resolved; null for a range or the last 24 hours. */
  @ApiProperty({
    type: [MaintenanceShiftFilterDto],
    nullable: true,
  })
  shifts: MaintenanceShiftFilterDto[] | null;

  /** More than one stretch: the time between them is not measured. */
  @ApiProperty({ example: false })
  separateShifts: boolean;

  /** `to` is now: a shift still running, or the last 24 hours. */
  @ApiProperty({ example: false })
  endsNow: boolean;

  @ApiProperty({ type: QcDashboardSummary })
  summary: QcDashboardSummary;

  /** Last visit newest first, then those without a visit by name. */
  @ApiProperty({ type: QcDashboardEquipment, isArray: true })
  equipment: QcDashboardEquipment[];

  /** Last visit newest first. */
  @ApiProperty({ type: QcDashboardInspector, isArray: true })
  inspectors: QcDashboardInspector[];

  /** Newest first. */
  @ApiProperty({ type: QcDashboardVisit, isArray: true })
  visits: QcDashboardVisit[];

  /** The records that found an issue, newest first. */
  @ApiProperty({ type: QcDashboardIssue, isArray: true })
  issues: QcDashboardIssue[];
}
