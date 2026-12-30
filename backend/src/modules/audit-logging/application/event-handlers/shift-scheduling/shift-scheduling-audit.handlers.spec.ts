import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ShiftDayCorrected } from '@shift-scheduling/domain/events/shift-day-corrected.event';
import { ShiftProgramSnapshot } from '@shift-scheduling/domain/events/shift-program.snapshot';
import { ShiftProgramCancelled } from '@shift-scheduling/domain/events/shift-program-cancelled.event';
import { ShiftProgramDefined } from '@shift-scheduling/domain/events/shift-program-defined.event';
import { ShiftProgramEdited } from '@shift-scheduling/domain/events/shift-program-edited.event';

import { ShiftDayCorrectedAuditHandler } from './shift-day-corrected.handler';
import { ShiftProgramCancelledAuditHandler } from './shift-program-cancelled.handler';
import { ShiftProgramDefinedAuditHandler } from './shift-program-defined.handler';
import { ShiftProgramEditedAuditHandler } from './shift-program-edited.handler';

function fakeProjector() {
  const projector = { project: jest.fn().mockResolvedValue() };
  return {
    projector,
    asPort: projector as unknown as AuditLogProjector,
  };
}

const MORNING = { name: 'صبح', from: '06:00', to: '18:00' };
const NIGHT = { name: 'شب', from: '18:00', to: '06:00' };

const REPAIRS: ShiftProgramSnapshot = {
  name: 'تعمیرات',
  kind: 'one_time',
  // 1405/10/14 06:00 in Tehran.
  startsAt: new Date('2027-01-04T02:30:00Z'),
  cycleDays: 2,
  days: [[MORNING, NIGHT], []],
};

const REPAIRS_LINES = [
  ['name', 'تعمیرات'],
  ['kind', 'یک باره'],
  ['startsAt', '1405/10/14 06:00'],
  ['cycleDays', '2'],
  ['day:1', 'صبح 06:00 تا 18:00، شب 18:00 تا 06:00'],
  ['day:2', 'تعطیل'],
];

describe('shift-scheduling audit handlers', () => {
  it('projects a defined program as Registered, a line per cycle day', async () => {
    const { projector, asPort } = fakeProjector();

    await new ShiftProgramDefinedAuditHandler(asPort).handle(
      new ShiftProgramDefined('program-1', REPAIRS),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ShiftProgram,
      'program-1',
      AuditAction.Registered,
      REPAIRS_LINES.map(([field, newValue]) => ({
        field,
        previousValue: '',
        newValue,
      })),
    );
  });

  it('projects a cancelled program as Cancelled, as it stood', async () => {
    const { projector, asPort } = fakeProjector();

    await new ShiftProgramCancelledAuditHandler(asPort).handle(
      new ShiftProgramCancelled('program-1', REPAIRS),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ShiftProgram,
      'program-1',
      AuditAction.Cancelled,
      REPAIRS_LINES.map(([field, previousValue]) => ({
        field,
        previousValue,
        newValue: '',
      })),
    );
  });

  it('projects an edit as the fields that changed, and only the cycle days that did', async () => {
    const { projector, asPort } = fakeProjector();

    await new ShiftProgramEditedAuditHandler(asPort).handle(
      new ShiftProgramEdited('program-1', 'تعمیرات', [
        { field: 'kind', previousValue: 'one_time', newValue: 'repeating' },
        {
          field: 'startsAt',
          previousValue: REPAIRS.startsAt,
          newValue: new Date('2027-01-05T14:30:00Z'),
        },
        { field: 'cycleDays', previousValue: 2, newValue: 3 },
        {
          field: 'days',
          previousValue: REPAIRS.days,
          newValue: [[MORNING, NIGHT], [NIGHT], []],
        },
      ]),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ShiftProgram,
      'program-1',
      AuditAction.Edited,
      [
        {
          field: 'kind',
          previousValue: 'یک باره',
          newValue: 'تکرارشونده',
        },
        {
          field: 'startsAt',
          previousValue: '1405/10/14 06:00',
          newValue: '1405/10/15 18:00',
        },
        { field: 'cycleDays', previousValue: '2', newValue: '3' },
        {
          field: 'day:2',
          previousValue: 'تعطیل',
          newValue: 'شب 18:00 تا 06:00',
        },
        { field: 'day:3', previousValue: '', newValue: 'تعطیل' },
      ],
      { field: 'name', value: 'تعمیرات' },
    );
  });

  it('gives a renamed program no subject: its name is among the lines', async () => {
    const { projector, asPort } = fakeProjector();

    await new ShiftProgramEditedAuditHandler(asPort).handle(
      new ShiftProgramEdited('program-1', 'تعمیرات سالانه', [
        {
          field: 'name',
          previousValue: 'تعمیرات',
          newValue: 'تعمیرات سالانه',
        },
      ]),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ShiftProgram,
      'program-1',
      AuditAction.Edited,
      [
        {
          field: 'name',
          previousValue: 'تعمیرات',
          newValue: 'تعمیرات سالانه',
        },
      ],
      null,
    );
  });

  it('projects a corrected day as DayCorrected, the day being its subject', async () => {
    const { projector, asPort } = fakeProjector();

    await new ShiftDayCorrectedAuditHandler(asPort).handle(
      new ShiftDayCorrected(
        'correction-1',
        '1405/10/16',
        [MORNING, NIGHT],
        [{ name: 'تعطیل', from: '06:00', to: '06:00' }],
      ),
    );

    expect(projector.project).toHaveBeenCalledWith(
      AuditRecordType.ShiftProgram,
      'correction-1',
      AuditAction.DayCorrected,
      [
        {
          field: 'shifts',
          previousValue: 'صبح 06:00 تا 18:00، شب 18:00 تا 06:00',
          newValue: 'تعطیل 06:00 تا 06:00',
        },
      ],
      { field: 'day', value: '1405/10/16' },
    );
  });
});
