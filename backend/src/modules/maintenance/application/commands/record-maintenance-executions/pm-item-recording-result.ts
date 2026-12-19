import { Identity } from '@framework/domain';
import { MaintenanceExecution } from '@maintenance/domain/maintenance-execution.aggregate';

export type PmItemRecordingOutcome = 'recorded' | 'refused';

/**
 * Why one plan item of a submission was refused — the problem type the
 * single-record route answers the same refusal with, plus
 * `pm-plan-item-not-found` for an id that is no plan item of this equipment
 * (the single route's 404 there is the generic `entity-not-found`).
 */
export type PmItemRecordingRefusal =
  | 'pm-plan-item-not-found'
  | 'pm-plan-item-deactivated'
  | 'equipment-retired'
  | 'pm-occurrence-already-recorded';

/**
 * What became of one plan item of a submission: `recorded`, with its
 * execution and the due date it was recorded for (made now, or by an
 * earlier sending of the same submission), or `refused`, with why.
 * `activityName` is the activity's current name, `null` when the equipment
 * has no plan item with that id.
 */
export class PmItemRecordingResult {
  private constructor(
    public readonly planItemId: string,
    public readonly activityName: string | null,
    public readonly outcome: PmItemRecordingOutcome,
    public readonly executionId: string | null,
    public readonly dueDate: string | null,
    public readonly problemType: PmItemRecordingRefusal | null,
  ) {}

  public static recorded(
    execution: MaintenanceExecution,
    activityName: string,
  ): PmItemRecordingResult {
    return new PmItemRecordingResult(
      execution.planItemId().asString(),
      activityName,
      'recorded',
      execution.id.asString(),
      execution.dueDate().asString(),
      null,
    );
  }

  public static refused(
    planItemId: Identity,
    activityName: string,
    problemType: Exclude<PmItemRecordingRefusal, 'pm-plan-item-not-found'>,
  ): PmItemRecordingResult {
    return new PmItemRecordingResult(
      planItemId.asString(),
      activityName,
      'refused',
      null,
      null,
      problemType,
    );
  }

  public static planItemNotFound(planItemId: Identity): PmItemRecordingResult {
    return new PmItemRecordingResult(
      planItemId.asString(),
      null,
      'refused',
      null,
      null,
      'pm-plan-item-not-found',
    );
  }
}

/** A submission's outcome, one result per plan item in the order submitted. */
export interface PmExecutionsRecording {
  readonly results: readonly PmItemRecordingResult[];
}
