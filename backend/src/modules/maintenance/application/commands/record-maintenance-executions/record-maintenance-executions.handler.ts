import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider, Identity } from '@framework/domain';
import { PmSubmissionMismatch } from '@maintenance/application/exceptions';
import { PM_SNAPSHOT_NAMES_LOCK } from '@maintenance/application/service/pm-snapshot-names-lock';
import { EquipmentIsRetired } from '@maintenance/domain/exceptions/equipment-is-retired.exception';
import { PmOccurrenceAlreadyRecorded } from '@maintenance/domain/exceptions/pm-occurrence-already-recorded.exception';
import { PmPlanItemAlreadyRecordedInSubmission } from '@maintenance/domain/exceptions/pm-plan-item-already-recorded-in-submission.exception';
import { PmPlanItemIsDeactivated } from '@maintenance/domain/exceptions/pm-plan-item-is-deactivated.exception';
import {
  MaintenanceExecution,
  Performer,
  PmSubmissionSending,
} from '@maintenance/domain/maintenance-execution.aggregate';
import { EquipmentRepository } from '@maintenance/domain/service/equipment.repository';
import { MaintenanceActivityRepository } from '@maintenance/domain/service/maintenance-activity.repository';
import { MaintenanceExecutionRepository } from '@maintenance/domain/service/maintenance-execution.repository';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import {
  PmExecutionsRecording,
  PmItemRecordingResult,
} from './pm-item-recording-result';
import {
  PmItemToRecord,
  RecordMaintenanceExecutionsCommand,
} from './record-maintenance-executions.command';

/** What every execution of one submission shares. */
interface SharedRecording {
  readonly command: RecordMaintenanceExecutionsCommand;
  readonly performedAt: Date;
  readonly performer: Performer;
}

/**
 * Several PM plan items of one equipment recorded in one submission, after
 * a scan of its QR (issue #161): one independent execution per ticked item,
 * all at one instant, by one performer, each with its own notes and
 * operating hours. Mirrors `RecordQcExecutionsHandler` (issue #132).
 *
 * In this order:
 * 1. An unknown equipment is the 404 (`entity-not-found`, as every PM route).
 * 2. The submission's earlier executions, if it was sent before. One made
 *    for another equipment or performer refuses the whole sending
 *    (`PmSubmissionMismatch`), recording nothing.
 * 3. Each item on its own, in the order submitted: one recorded before in
 *    this submission is reported with that execution; an id that is no plan
 *    item of this equipment is refused as `pm-plan-item-not-found`;
 *    otherwise it goes through the same gate as a single record
 *    (`Equipment.recordExecutionOf`) — a deactivated row or retired
 *    equipment is refused with the single route's problem type.
 *
 * **Each item is its own unit of work, deliberately not one for the whole
 * submission.** Each is its own transaction with its own audit entry (ADR
 * 0007), so one item's refusal or failure never undoes another's execution.
 * Each holds `PM_SNAPSHOT_NAMES_LOCK`, as the single route does, so the names
 * it snapshots cannot race a correction — and so two sendings of one
 * submission at once run their items one at a time: the second finds the
 * first's execution (step 3) instead of recording the next occurrence.
 *
 * The unique keys are the backstop for a writer not holding the lock: a
 * save refused by the one on (submission, plan item) — or on (plan item, due
 * date), which Postgres may check first — is answered by re-reading the
 * submission and reporting the execution that got there first (or refusing
 * as `PmSubmissionMismatch` if that one was sent for another equipment or
 * performer). Only an occurrence recorded by something else is refused as
 * `pm-occurrence-already-recorded`. The re-read runs after the failed unit
 * of work, since a unique violation aborts the transaction it happens in.
 *
 * Same accepted race as `RecordMaintenanceExecutionHandler`: the equipment
 * is not locked against a retirement or deactivation.
 */
@CommandHandler(RecordMaintenanceExecutionsCommand)
export class RecordMaintenanceExecutionsHandler implements ICommandHandler<
  RecordMaintenanceExecutionsCommand,
  PmExecutionsRecording
> {
  constructor(
    private readonly equipmentRepository: EquipmentRepository,
    private readonly activityRepository: MaintenanceActivityRepository,
    private readonly executionRepository: MaintenanceExecutionRepository,
    private readonly clock: Clock,
    private readonly displayNameProvider: DisplayNameProvider,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(
    command: RecordMaintenanceExecutionsCommand,
  ): Promise<PmExecutionsRecording> {
    await this.equipmentRepository.get(command.equipmentId);
    const recordedBefore = await this.executionRepository.ofSubmission(
      command.submissionId,
    );
    for (const execution of recordedBefore) {
      assertSentAs(execution, command);
    }

    const shared: SharedRecording = {
      command,
      performedAt: this.clock.now(),
      performer: {
        id: command.performedById,
        name: await this.displayNameProvider.getName(command.performedById),
      },
    };

    const results: PmItemRecordingResult[] = [];
    for (const ticked of command.items) {
      results.push(await this.recordOne(ticked, shared));
    }
    return { results };
  }

  private async recordOne(
    ticked: PmItemToRecord,
    shared: SharedRecording,
  ): Promise<PmItemRecordingResult> {
    const named: { activityName: string | null } = { activityName: null };
    try {
      return await this.unitOfWork.runExclusively(PM_SNAPSHOT_NAMES_LOCK, () =>
        this.recordUnderLock(ticked, shared, named),
      );
    } catch (error) {
      if (
        named.activityName !== null &&
        (error instanceof PmPlanItemAlreadyRecordedInSubmission ||
          error instanceof PmOccurrenceAlreadyRecorded)
      ) {
        const meanwhile = recordOf(
          await this.executionRepository.ofSubmission(
            shared.command.submissionId,
          ),
          ticked.planItemId,
        );
        if (meanwhile) {
          assertSentAs(meanwhile, shared.command);
          return PmItemRecordingResult.recorded(meanwhile, named.activityName);
        }
        if (error instanceof PmOccurrenceAlreadyRecorded) {
          return PmItemRecordingResult.refused(
            ticked.planItemId,
            named.activityName,
            'pm-occurrence-already-recorded',
          );
        }
      }
      throw error;
    }
  }

  /**
   * One item, inside its unit of work. `named` carries the activity's
   * current name out, for a refusal only known once the unit has failed.
   */
  private async recordUnderLock(
    ticked: PmItemToRecord,
    shared: SharedRecording,
    named: { activityName: string | null },
  ): Promise<PmItemRecordingResult> {
    const { command } = shared;
    const equipment = await this.equipmentRepository.get(command.equipmentId);
    const item = equipment
      .planItems()
      .find((candidate) => candidate.id.equals(ticked.planItemId));
    if (!item) {
      return PmItemRecordingResult.planItemNotFound(ticked.planItemId);
    }
    const activity = await this.activityRepository.get(item.activityId());
    named.activityName = activity.name().asString();

    const earlier = recordOf(
      await this.executionRepository.ofSubmission(command.submissionId),
      item.id,
    );
    if (earlier) {
      assertSentAs(earlier, command);
      return PmItemRecordingResult.recorded(earlier, named.activityName);
    }

    let execution: MaintenanceExecution;
    try {
      execution = equipment.recordExecutionOf(
        item.id,
        activity.name(),
        await this.executionRepository.forPlanItem(item.id),
        shared.performedAt,
        shared.performer,
        {
          notes: ticked.notes ?? null,
          operatingHours: ticked.operatingHours,
          submissionId: command.submissionId,
        },
      );
    } catch (error) {
      if (error instanceof PmPlanItemIsDeactivated) {
        return PmItemRecordingResult.refused(
          item.id,
          named.activityName,
          'pm-plan-item-deactivated',
        );
      }
      if (error instanceof EquipmentIsRetired) {
        return PmItemRecordingResult.refused(
          item.id,
          named.activityName,
          'equipment-retired',
        );
      }
      throw error;
    }
    await this.executionRepository.save(execution);
    return PmItemRecordingResult.recorded(execution, named.activityName);
  }
}

function sendingOf(
  command: RecordMaintenanceExecutionsCommand,
): PmSubmissionSending {
  return {
    equipmentId: command.equipmentId,
    performedById: command.performedById,
  };
}

function assertSentAs(
  execution: MaintenanceExecution,
  command: RecordMaintenanceExecutionsCommand,
): void {
  if (!execution.wasSentAs(sendingOf(command))) {
    throw PmSubmissionMismatch.of(command.submissionId);
  }
}

function recordOf(
  executions: readonly MaintenanceExecution[],
  planItemId: Identity,
): MaintenanceExecution | undefined {
  return executions.find((execution) =>
    execution.planItemId().equals(planItemId),
  );
}
