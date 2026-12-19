import { DomainEvent, EntityNotFound, Identity } from '@framework/domain';
import { PmPlanItemAlreadyRecordedInSubmission } from '@maintenance/domain/exceptions/pm-plan-item-already-recorded-in-submission.exception';
import {
  MaintenanceExecution,
  Performer,
} from '@maintenance/domain/maintenance-execution.aggregate';
import {
  MaintenanceExecutionRepository,
  PlanItemDueDateRange,
} from '@maintenance/domain/service/maintenance-execution.repository';
import { CalendarDateRange } from '@maintenance/domain/value/calendar-date-range.vo';

export class InMemoryMaintenanceExecutionRepository extends MaintenanceExecutionRepository {
  private readonly executionsById = new Map<string, MaintenanceExecution>();
  readonly savedEvents: DomainEvent[] = [];

  find(id: Identity): Promise<MaintenanceExecution | null> {
    return Promise.resolve(this.executionsById.get(id.asString()) ?? null);
  }

  async get(id: Identity): Promise<MaintenanceExecution> {
    const execution = await this.find(id);
    if (!execution) {
      throw EntityNotFound.withId(id);
    }
    return execution;
  }

  // The unique key on (submission, plan item) as the database holds it.
  save(entity: MaintenanceExecution): Promise<void> {
    const submissionId = entity.submissionId();
    if (submissionId && this.recordedInSubmission(entity, submissionId)) {
      return Promise.reject(
        PmPlanItemAlreadyRecordedInSubmission.of(
          submissionId.asString(),
          entity.planItemId().asString(),
        ),
      );
    }
    this.executionsById.set(entity.id.asString(), entity);
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  delete(entity: MaintenanceExecution): Promise<void> {
    this.executionsById.delete(entity.id.asString());
    this.savedEvents.push(...entity.releaseEvents());
    return Promise.resolve();
  }

  deleteOfPlanItems(planItemIds: readonly Identity[]): Promise<void> {
    for (const execution of this.ofPlanItems(planItemIds)) {
      this.executionsById.delete(execution.id.asString());
    }
    return Promise.resolve();
  }

  deleteOfEquipment(equipmentId: Identity): Promise<void> {
    for (const execution of this.executionsById.values()) {
      if (execution.equipmentId().equals(equipmentId)) {
        this.executionsById.delete(execution.id.asString());
      }
    }
    return Promise.resolve();
  }

  forPlanItem(planItemId: Identity): Promise<MaintenanceExecution[]> {
    return Promise.resolve(
      [...this.executionsById.values()].filter((execution) =>
        execution.planItemId().equals(planItemId),
      ),
    );
  }

  ofSubmission(submissionId: Identity): Promise<MaintenanceExecution[]> {
    return Promise.resolve(
      this.all().filter(
        (execution) => execution.submissionId()?.equals(submissionId) === true,
      ),
    );
  }

  forEquipment(equipmentId: Identity): Promise<MaintenanceExecution[]> {
    return Promise.resolve(
      [...this.executionsById.values()].filter((execution) =>
        execution.equipmentId().equals(equipmentId),
      ),
    );
  }

  forEquipments(
    equipmentIds: readonly Identity[],
  ): Promise<MaintenanceExecution[]> {
    return Promise.resolve(
      [...this.executionsById.values()].filter((execution) =>
        equipmentIds.some((id) => id.equals(execution.equipmentId())),
      ),
    );
  }

  dueIn(
    planItemIds: readonly Identity[],
    range: CalendarDateRange,
  ): Promise<MaintenanceExecution[]> {
    return Promise.resolve(
      this.ofPlanItems(planItemIds).filter((execution) =>
        range.contains(execution.dueDate()),
      ),
    );
  }

  dueOrPerformedIn(
    planItemIds: readonly Identity[],
    range: CalendarDateRange,
  ): Promise<MaintenanceExecution[]> {
    return Promise.resolve(
      this.ofPlanItems(planItemIds).filter(
        (execution) =>
          range.contains(execution.dueDate()) ||
          range.contains(execution.performedOn()),
      ),
    );
  }

  dueWithinOwnRanges(
    ranges: readonly PlanItemDueDateRange[],
  ): Promise<MaintenanceExecution[]> {
    return Promise.resolve(
      [...this.executionsById.values()].filter((execution) =>
        ranges.some(
          ({ planItemId, range }) =>
            planItemId.equals(execution.planItemId()) &&
            range.contains(execution.dueDate()),
        ),
      ),
    );
  }

  performers(): Promise<Performer[]> {
    const latestById = new Map<string, MaintenanceExecution>();
    for (const execution of this.executionsById.values()) {
      const id = execution.performedById().asString();
      const latest = latestById.get(id);
      if (!latest || execution.performedAt() > latest.performedAt()) {
        latestById.set(id, execution);
      }
    }
    return Promise.resolve(
      [...latestById.values()].map((execution) => ({
        id: execution.performedById(),
        name: execution.performedByName(),
      })),
    );
  }

  private ofPlanItems(
    planItemIds: readonly Identity[],
  ): MaintenanceExecution[] {
    return [...this.executionsById.values()].filter((execution) =>
      planItemIds.some((id) => id.equals(execution.planItemId())),
    );
  }

  private recordedInSubmission(
    entity: MaintenanceExecution,
    submissionId: Identity,
  ): boolean {
    return this.all().some(
      (execution) =>
        !execution.id.equals(entity.id) &&
        execution.submissionId()?.equals(submissionId) === true &&
        execution.planItemId().equals(entity.planItemId()),
    );
  }

  /** Every execution, in the order they were saved. */
  all(): MaintenanceExecution[] {
    return [...this.executionsById.values()];
  }

  seed(execution: MaintenanceExecution): MaintenanceExecution {
    this.executionsById.set(execution.id.asString(), execution);
    execution.releaseEvents();
    return execution;
  }
}
