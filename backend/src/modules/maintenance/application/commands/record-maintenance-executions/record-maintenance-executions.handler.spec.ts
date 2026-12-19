import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { EntityNotFound, Identity } from '@framework/domain';
import { PmSubmissionMismatch } from '@maintenance/application/exceptions';
import { PM_SNAPSHOT_NAMES_LOCK } from '@maintenance/application/service/pm-snapshot-names-lock';
import {
  FixedClock,
  tehranMorningOf,
} from '@maintenance/application/support/fixed-clock';
import { InMemoryMaintenanceExecutionRepository } from '@maintenance/application/support/in-memory-maintenance-execution-repository';
import { MaintenanceWorld } from '@maintenance/application/support/maintenance-world';
import { StubDisplayNameProvider } from '@maintenance/application/support/stub-display-name-provider';
import { MaintenanceExecutionRecorded } from '@maintenance/domain/events/maintenance-execution-recorded.event';
import { MaintenanceExecution } from '@maintenance/domain/maintenance-execution.aggregate';
import { ReadonlyPmPlanItem } from '@maintenance/domain/pm-plan-item.entity';
import { MaintenanceActivityName } from '@maintenance/domain/value/maintenance-activity-name.vo';
import { OperatingHours } from '@maintenance/domain/value/operating-hours.vo';

import {
  PmExecutionsRecording,
  PmItemRecordingResult,
} from './pm-item-recording-result';
import {
  PmItemToRecord,
  RecordMaintenanceExecutionsCommand,
} from './record-maintenance-executions.command';
import { RecordMaintenanceExecutionsHandler } from './record-maintenance-executions.handler';

const INSPECTOR = Identity.new();
const ANOTHER_INSPECTOR = Identity.new();
const TODAY = '2026-07-08';
const NOW = tehranMorningOf(TODAY);

/** A clock that moves on a minute each time it is read. */
class TickingClock extends FixedClock {
  private reads = 0;

  now(): Date {
    return new Date(super.now().getTime() + 60_000 * this.reads++);
  }
}

/**
 * A second sending of the same submission saved between this one's lookup
 * and its save, as two requests at once would be without the lock: its
 * execution lands just before this save, which the unique key then refuses.
 */
class RacedExecutionRepository extends InMemoryMaintenanceExecutionRepository {
  private theOtherSending: (() => MaintenanceExecution) | null = null;

  racedBy(theOtherSending: () => MaintenanceExecution): void {
    this.theOtherSending = theOtherSending;
  }

  save(entity: MaintenanceExecution): Promise<void> {
    if (this.theOtherSending) {
      this.seed(this.theOtherSending());
      this.theOtherSending = null;
    }
    return super.save(entity);
  }
}

// Two activities of «اکسترودر 1», today 07/08: an oil change every 7 days
// from 07/08 (due today) and a lubrication every 30 days from 07/05
// (overdue).
function makeSut(
  options: {
    clock?: FixedClock;
    executionRepository?: InMemoryMaintenanceExecutionRepository;
  } = {},
) {
  const world = new MaintenanceWorld(TODAY);
  const extruder = world.equipment('اکسترودر 1');
  const oilChange = world.planItem(
    extruder,
    world.activity('تعویض روغن'),
    7,
    '2026-07-08',
  );
  const lubrication = world.planItem(
    extruder,
    world.activity('روغن کاری'),
    30,
    '2026-07-05',
  );
  const executionRepository =
    options.executionRepository ?? world.executionRepository;
  const unitOfWork = new ImmediateUnitOfWork();
  const sut = new RecordMaintenanceExecutionsHandler(
    world.equipmentRepository,
    world.activityRepository,
    executionRepository,
    options.clock ?? world.clock,
    new StubDisplayNameProvider()
      .name(INSPECTOR, 'مسلمی')
      .name(ANOTHER_INSPECTOR, 'نیکروش'),
    unitOfWork,
  );
  return {
    world,
    sut,
    extruder,
    oilChange,
    lubrication,
    executionRepository,
    unitOfWork,
  };
}

function ticked(
  item: { id: Identity },
  report: { notes?: string; operatingHours?: number } = {},
): PmItemToRecord {
  return {
    planItemId: item.id,
    notes: report.notes,
    operatingHours:
      report.operatingHours === undefined
        ? null
        : OperatingHours.of(report.operatingHours),
  };
}

function submission(
  equipmentId: Identity,
  items: PmItemToRecord[],
  submissionId: Identity = Identity.new(),
  performedById: Identity = INSPECTOR,
): RecordMaintenanceExecutionsCommand {
  return new RecordMaintenanceExecutionsCommand(
    equipmentId,
    performedById,
    submissionId,
    items,
  );
}

/** Sends `command` each time it is called: the same submission, resent. */
function sameSubmissionEachTime(
  sut: RecordMaintenanceExecutionsHandler,
  command: RecordMaintenanceExecutionsCommand,
): () => Promise<PmExecutionsRecording> {
  return () => sut.execute(command);
}

function executionOf(
  repository: InMemoryMaintenanceExecutionRepository,
  item: ReadonlyPmPlanItem,
): MaintenanceExecution {
  const found = repository
    .all()
    .find((execution) => execution.planItemId().equals(item.id));
  if (!found) {
    throw new Error(`no execution of ${item.activityName()}`);
  }
  return found;
}

describe('RecordMaintenanceExecutionsHandler', () => {
  it('records each item with one shared instant and its own notes and hours', async () => {
    const { sut, extruder, oilChange, lubrication, executionRepository } =
      makeSut({ clock: new TickingClock(NOW) });

    await sut.execute(
      submission(extruder.id, [
        ticked(oilChange, { notes: 'فیلتر هم عوض شد', operatingHours: 1250.5 }),
        ticked(lubrication),
      ]),
    );

    const oil = executionOf(executionRepository, oilChange);
    const lube = executionOf(executionRepository, lubrication);
    expect(executionRepository.savedEvents).toEqual([
      new MaintenanceExecutionRecorded(
        oil.id.asString(),
        extruder.id.asString(),
        'اکسترودر 1',
        oilChange.id.asString(),
        'تعویض روغن',
        '2026-07-08',
        NOW,
        'مسلمی',
        'فیلتر هم عوض شد',
        1250.5,
      ),
      new MaintenanceExecutionRecorded(
        lube.id.asString(),
        extruder.id.asString(),
        'اکسترودر 1',
        lubrication.id.asString(),
        'روغن کاری',
        '2026-07-05',
        NOW,
        'مسلمی',
        null,
        null,
      ),
    ]);
  });

  it('reports each item recorded with its due date, in the order submitted', async () => {
    const { sut, extruder, oilChange, lubrication, executionRepository } =
      makeSut();

    const { results } = await sut.execute(
      submission(extruder.id, [ticked(lubrication), ticked(oilChange)]),
    );

    expect(results).toEqual([
      PmItemRecordingResult.recorded(
        executionOf(executionRepository, lubrication),
        'روغن کاری',
      ),
      PmItemRecordingResult.recorded(
        executionOf(executionRepository, oilChange),
        'تعویض روغن',
      ),
    ]);
    expect(results.map((result) => result.dueDate)).toEqual([
      '2026-07-05',
      '2026-07-08',
    ]);
  });

  it('gives an item not ticked no execution', async () => {
    const { sut, extruder, oilChange, lubrication, executionRepository } =
      makeSut();

    await sut.execute(submission(extruder.id, [ticked(oilChange)]));

    expect(
      executionRepository
        .all()
        .filter((execution) => execution.planItemId().equals(lubrication.id)),
    ).toEqual([]);
  });

  it('returns refused for an inactive row and still records the others', async () => {
    const { sut, extruder, oilChange, lubrication, executionRepository } =
      makeSut();
    extruder.deactivatePlanItem(lubrication.id, NOW);

    const { results } = await sut.execute(
      submission(extruder.id, [ticked(lubrication), ticked(oilChange)]),
    );

    expect(results).toEqual([
      PmItemRecordingResult.refused(
        lubrication.id,
        'روغن کاری',
        'pm-plan-item-deactivated',
      ),
      PmItemRecordingResult.recorded(
        executionOf(executionRepository, oilChange),
        'تعویض روغن',
      ),
    ]);
    expect(executionRepository.all()).toHaveLength(1);
  });

  it('refuses a plan item of another equipment, recording nothing for it', async () => {
    const { world, sut, extruder, oilChange, executionRepository } = makeSut();
    const press = world.equipment('پرس 2');
    const pressItem = world.planItem(
      press,
      world.activity('بازدید برق'),
      7,
      '2026-07-08',
    );

    const { results } = await sut.execute(
      submission(extruder.id, [ticked(pressItem), ticked(oilChange)]),
    );

    expect(results).toEqual([
      PmItemRecordingResult.planItemNotFound(pressItem.id),
      PmItemRecordingResult.recorded(
        executionOf(executionRepository, oilChange),
        'تعویض روغن',
      ),
    ]);
    expect(
      executionRepository
        .all()
        .filter((execution) => execution.planItemId().equals(pressItem.id)),
    ).toEqual([]);
  });

  it('refuses every item of retired equipment, recording nothing', async () => {
    const { sut, extruder, oilChange, executionRepository } = makeSut();
    extruder.retire(NOW);

    const { results } = await sut.execute(
      submission(extruder.id, [ticked(oilChange)]),
    );

    expect(results).toEqual([
      PmItemRecordingResult.refused(
        oilChange.id,
        'تعویض روغن',
        'equipment-retired',
      ),
    ]);
    expect(executionRepository.all()).toEqual([]);
  });

  it('refuses unknown equipment', async () => {
    const { sut, oilChange } = makeSut();

    await expect(
      sut.execute(submission(Identity.new(), [ticked(oilChange)])),
    ).rejects.toBeInstanceOf(EntityNotFound);
  });

  // Issue #110 (reviewer M3), as on the single route: each item snapshots
  // the names under the lock a name correction holds.
  it('records each item under the lock a name correction holds', async () => {
    const { sut, extruder, oilChange, lubrication, unitOfWork } = makeSut();

    await sut.execute(
      submission(extruder.id, [ticked(oilChange), ticked(lubrication)]),
    );

    expect(unitOfWork.lockKeysTaken()).toEqual([
      PM_SNAPSHOT_NAMES_LOCK,
      PM_SNAPSHOT_NAMES_LOCK,
    ]);
  });

  describe('sent again (the same submission)', () => {
    it('a resend reports the earlier records and records nothing new', async () => {
      const { sut, extruder, oilChange, lubrication, executionRepository } =
        makeSut();
      const sending = sameSubmissionEachTime(
        sut,
        submission(extruder.id, [ticked(oilChange), ticked(lubrication)]),
      );
      const first = await sending();
      executionRepository.savedEvents.length = 0;

      const again = await sending();

      expect(again).toEqual(first);
      expect(executionRepository.all()).toHaveLength(2);
      expect(executionRepository.savedEvents).toEqual([]);
    });

    it('a resend after a partial result records only what was missing', async () => {
      const { sut, extruder, oilChange, lubrication, executionRepository } =
        makeSut();
      const submissionId = Identity.new();
      await sut.execute(
        submission(extruder.id, [ticked(oilChange)], submissionId),
      );
      const oil = executionOf(executionRepository, oilChange);

      const { results } = await sut.execute(
        submission(
          extruder.id,
          [ticked(oilChange), ticked(lubrication)],
          submissionId,
        ),
      );

      expect(executionRepository.all()).toHaveLength(2);
      expect(results).toEqual([
        PmItemRecordingResult.recorded(oil, 'تعویض روغن'),
        PmItemRecordingResult.recorded(
          executionOf(executionRepository, lubrication),
          'روغن کاری',
        ),
      ]);
    });

    it('answers what it recorded even once the equipment is retired', async () => {
      const { sut, extruder, oilChange } = makeSut();
      const sending = sameSubmissionEachTime(
        sut,
        submission(extruder.id, [ticked(oilChange)]),
      );
      const first = await sending();
      extruder.retire(NOW);

      const again = await sending();

      expect(again).toEqual(first);
    });

    it('answers 409 pm-submission-mismatch when the submission was sent by another performer', async () => {
      const { sut, extruder, oilChange, lubrication, executionRepository } =
        makeSut();
      const submissionId = Identity.new();
      await sut.execute(
        submission(extruder.id, [ticked(oilChange)], submissionId),
      );

      const refusal = sut.execute(
        submission(
          extruder.id,
          [ticked(oilChange), ticked(lubrication)],
          submissionId,
          ANOTHER_INSPECTOR,
        ),
      );

      await expect(refusal).rejects.toBeInstanceOf(PmSubmissionMismatch);
      expect(executionRepository.all()).toHaveLength(1);
    });

    it('answers 409 pm-submission-mismatch when the submission was sent for another equipment', async () => {
      const { world, sut, extruder, oilChange, executionRepository } =
        makeSut();
      const press = world.equipment('پرس 2');
      const pressItem = world.planItem(
        press,
        world.activity('بازدید برق'),
        7,
        '2026-07-08',
      );
      const submissionId = Identity.new();
      await sut.execute(
        submission(extruder.id, [ticked(oilChange)], submissionId),
      );

      const refusal = sut.execute(
        submission(press.id, [ticked(pressItem)], submissionId),
      );

      await expect(refusal).rejects.toBeInstanceOf(PmSubmissionMismatch);
      expect(executionRepository.all()).toHaveLength(1);
    });

    it('reports the execution of a sending saved at the same time, making none', async () => {
      const submissionId = Identity.new();
      const raced = new RacedExecutionRepository();
      const { sut, extruder, oilChange } = makeSut({
        executionRepository: raced,
      });
      const theOtherSendings = extruder.recordExecutionOf(
        oilChange.id,
        MaintenanceActivityName.fromString('تعویض روغن'),
        [],
        NOW,
        { id: INSPECTOR, name: 'مسلمی' },
        { notes: null, operatingHours: null, submissionId },
      );
      raced.racedBy(() => theOtherSendings);

      const { results } = await sut.execute(
        submission(extruder.id, [ticked(oilChange)], submissionId),
      );

      expect(results).toEqual([
        PmItemRecordingResult.recorded(theOtherSendings, 'تعویض روغن'),
      ]);
      expect(raced.all()).toHaveLength(1);
      expect(raced.savedEvents).toEqual([]);
    });

    it('refuses it whole when a sending saved at the same time came from another performer', async () => {
      const submissionId = Identity.new();
      const raced = new RacedExecutionRepository();
      const { sut, extruder, oilChange } = makeSut({
        executionRepository: raced,
      });
      raced.racedBy(() =>
        extruder.recordExecutionOf(
          oilChange.id,
          MaintenanceActivityName.fromString('تعویض روغن'),
          [],
          NOW,
          { id: ANOTHER_INSPECTOR, name: 'نیکروش' },
          { notes: null, operatingHours: null, submissionId },
        ),
      );

      const refusal = sut.execute(
        submission(extruder.id, [ticked(oilChange)], submissionId),
      );

      await expect(refusal).rejects.toBeInstanceOf(PmSubmissionMismatch);
      expect(raced.savedEvents).toEqual([]);
    });
  });

  it('records the same items again in a new submission, for their next occurrences', async () => {
    const { sut, extruder, oilChange, executionRepository } = makeSut();
    await sut.execute(submission(extruder.id, [ticked(oilChange)]));

    await sut.execute(submission(extruder.id, [ticked(oilChange)]));

    expect(
      executionRepository
        .all()
        .map((execution) => execution.dueDate().asString()),
    ).toEqual(['2026-07-08', '2026-07-15']);
  });
});
