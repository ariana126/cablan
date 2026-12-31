import {
  ShiftCalendarReader,
  ShiftRef,
  TimeWindow,
} from '@framework/application';
import { Role } from '@framework/domain';
import { ApplyToRelatedRecordsResolver } from '@framework/infrastructure';
import {
  SignedInTestApp,
  signedInTestApp,
} from '@framework/infrastructure/http/support/signed-in-test-app';
import { GetEquipmentMaintenanceHistoryHandler } from '@maintenance/application/queries/get-equipment-maintenance-history/get-equipment-maintenance-history.handler';
import { PmPlanReader } from '@maintenance/application/service/pm-plan-reader';
import { tehranMorningOf } from '@maintenance/application/support/fixed-clock';
import { MaintenanceWorld } from '@maintenance/application/support/maintenance-world';
import { StubShiftCalendarReader } from '@maintenance/application/support/stub-shift-calendar-reader';
import { EquipmentRepository } from '@maintenance/domain/service/equipment.repository';
import { MaintenanceExecutionRepository } from '@maintenance/domain/service/maintenance-execution.repository';
import { PM_SCHEDULE_ROLES } from '@maintenance/domain/value/maintenance-roles';
import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import request from 'supertest';

import { EquipmentController } from './equipment.controller';

/** Knows one shift, whose window holds the job. */
class CalendarOfOneShift extends StubShiftCalendarReader {
  override windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]> {
    return Promise.resolve(
      shifts.some(({ date }) => date === '1405/04/15')
        ? [
            {
              start: new Date('2026-07-06T02:30:00.000Z'),
              end: new Date('2026-07-06T14:30:00.000Z'),
            },
          ]
        : [],
    );
  }
}

/**
 * «اکسترودر 1»'s weekly oil change from 2026-07-01, done once, today 07/16.
 * The real handler answers, since some bodies are its to refuse.
 */
const world = new MaintenanceWorld('2026-07-16');
const extruder = world.equipment('اکسترودر 1');
const item = world.planItem(
  extruder,
  world.activity('تعویض روغن'),
  7,
  '2026-07-01',
);
world.executed(extruder, item, '2026-07-01', tehranMorningOf('2026-07-06'));

@Module({
  imports: [CqrsModule.forRoot()],
  controllers: [EquipmentController],
  providers: [
    ApplyToRelatedRecordsResolver,
    GetEquipmentMaintenanceHistoryHandler,
    { provide: EquipmentRepository, useValue: world.equipmentRepository },
    {
      provide: MaintenanceExecutionRepository,
      useValue: world.executionRepository,
    },
    { provide: ShiftCalendarReader, useClass: CalendarOfOneShift },
    {
      provide: PmPlanReader,
      useValue: new PmPlanReader(
        world.activityRepository,
        world.executionRepository,
        world.clock,
      ),
    },
  ],
})
class MaintenanceHistoryHttpModule {}

const HISTORY = `/api/equipment/${extruder.id.asString()}/maintenance-history`;
const OUTSIDE_PM_SCHEDULE = Object.values(Role).filter(
  (role) => !PM_SCHEDULE_ROLES.includes(role),
);
const A_SHIFT = { date: '1405/04/15', name: 'شب' };
const A_RANGE = {
  from: '2026-07-04T20:30:00.000Z',
  to: '2026-07-10T20:29:59.999Z',
};

// Issue #209: the history is read by a POST, a selection of shifts not
// fitting a URL.
describe('POST /equipment/:id/maintenance-history/search', () => {
  let sut: SignedInTestApp;

  beforeAll(async () => {
    sut = await signedInTestApp([MaintenanceHistoryHttpModule]);
  });

  afterAll(async () => {
    await sut.app.close();
  });

  async function search(role: Role, body: object) {
    return request(sut.app.getHttpServer())
      .post(`${HISTORY}/search`)
      .set('Authorization', await sut.bearerFor(role))
      .send(body);
  }

  it.each(PM_SCHEDULE_ROLES)('answers 200 for %s', async (role) => {
    const response = await search(role, {});

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(2);
  });

  it.each(OUTSIDE_PM_SCHEDULE)('answers 403 for %s', async (role) => {
    const response = await search(role, {});

    expect(response.status).toBe(403);
  });

  it.each([
    ['shifts', { shifts: [A_SHIFT] }, 1],
    ['a range', A_RANGE, 2],
    [
      'the page’s widest range',
      { from: '1999-12-31T20:30:00.000Z', to: '2100-12-31T20:29:59.999Z' },
      2,
    ],
    ['null for each', { shifts: null, from: null, to: null }, 2],
    ['no shift', { shifts: [] }, 0],
    [
      'a date that does not exist',
      { shifts: [{ date: '1405/13/40', name: 'شب' }] },
      0,
    ],
  ])('takes %s', async (_label, body, entries) => {
    const response = await search(Role.PmInspector, body);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(entries);
  });

  it.each([
    ['shifts with a range', { shifts: [A_SHIFT], ...A_RANGE }, 'shifts'],
    ['only a start', { from: A_RANGE.from }, 'to'],
    ['only an end', { to: A_RANGE.to }, 'from'],
    ['a start after the end', { from: A_RANGE.to, to: A_RANGE.from }, 'from'],
    ['a start that is no instant', { ...A_RANGE, from: 'دیروز' }, 'from'],
    ['a week date', { ...A_RANGE, from: '2026-W27-1' }, 'from'],
    [
      'a start before the module’s dates',
      { ...A_RANGE, from: '0000-01-01T00:00:00.000Z' },
      'from',
    ],
    [
      'an end past the module’s dates',
      { ...A_RANGE, to: '9999-12-31T23:00:00.000Z' },
      'to',
    ],
    [
      'more than 400 shifts',
      { shifts: Array.from({ length: 401 }, () => A_SHIFT) },
      'shifts',
    ],
    [
      'a date written otherwise',
      { shifts: [{ date: '1405-07-06', name: 'شب' }] },
      'shifts',
    ],
    [
      'a shift without a name',
      { shifts: [{ ...A_SHIFT, name: '' }] },
      'shifts',
    ],
    ['a list for a shift', { shifts: [[]] }, 'shifts'],
  ])('answers 400 for %s', async (_label, body, field) => {
    const response = await search(Role.PmInspector, body);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      type: expect.stringMatching(/\/validation-error$/) as unknown,
      errors: [expect.objectContaining({ field })],
    });
  });

  it('no longer answers a GET', async () => {
    const response = await request(sut.app.getHttpServer())
      .get(HISTORY)
      .set('Authorization', await sut.bearerFor(Role.PmInspector));

    expect(response.status).toBe(404);
  });
});
