import { Clock, Role, SHIFT_PLANNER_ROLES } from '@framework/domain';
import {
  SignedInTestApp,
  signedInTestApp,
} from '@framework/infrastructure/http/support/signed-in-test-app';
import { CqrsModule } from '@nestjs/cqrs';
import { FixedClock } from '@shift-scheduling/application/support/fixed-clock';
import { InMemoryShiftDayCorrectionRepository } from '@shift-scheduling/application/support/in-memory-shift-day-correction-repository';
import { InMemoryShiftProgramRepository } from '@shift-scheduling/application/support/in-memory-shift-program-repository';
import {
  program,
  WORKDAY,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { ShiftDayCorrectionRepository } from '@shift-scheduling/domain/service/shift-day-correction.repository';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';
import { ShiftProgram } from '@shift-scheduling/domain/shift-program.aggregate';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import request from 'supertest';

// Before today, or the guard would take a token signed now for an expired one.
// Thursday 1404/10/11, 11:30 in Tehran: the morning shift is running.
const NOW = new Date('2026-01-01T08:00:00Z');
const TODAY = '2026-01-01';
const NEXT_MORNING = '2026-01-02T02:30:00.000Z';
const PROBLEMS = 'https://my-api-doc.dev/problems/';
const UNKNOWN_ID = '550e8400-e29b-41d4-a716-446655440000';

const MORNING = { name: 'صبح', from: '06:00', to: '18:00' };
const NIGHT = { name: 'شب', from: '18:00', to: '06:00' };

/** Two shifts a day since 1404/09/29 06:00. */
const everyDay = () =>
  program({
    name: 'روزانه',
    kind: 'repeating',
    startsAt: new Date('2025-12-20T02:30:00Z'),
    days: [WORKDAY],
  });

const aProgram = {
  name: 'تعمیرات',
  kind: 'one_time',
  startsAt: NEXT_MORNING,
  cycleDays: 2,
  days: [{ shifts: [MORNING, NIGHT] }, { shifts: [] }],
};

type Method = 'get' | 'post' | 'put' | 'delete';

/** What the planners alone may do: the programs, and correcting a day. */
const PLANNER_ROUTES: readonly [Method, string, object?][] = [
  ['get', '/api/shift-programs'],
  ['post', '/api/shift-programs', aProgram],
  ['put', `/api/shift-programs/${UNKNOWN_ID}`, aProgram],
  ['delete', `/api/shift-programs/${UNKNOWN_ID}`],
  ['put', `/api/shift-calendar/days/${TODAY}`, { shifts: [] }],
];

const CALENDAR_READS = [
  `/api/shift-calendar/days?from=${TODAY}&to=${TODAY}`,
  '/api/shift-calendar/current',
  '/api/shift-calendar/recent-shifts?preset=current',
];

const OUTSIDERS = Object.values(Role).filter(
  (role) => !SHIFT_PLANNER_ROLES.includes(role),
);

describe('the shift-scheduling routes', () => {
  let testApp: SignedInTestApp;

  async function start(...programs: ShiftProgram[]) {
    testApp = await signedInTestApp(
      [CqrsModule.forRoot(), ShiftSchedulingModule],
      [
        {
          token: ShiftProgramRepository,
          useValue: new InMemoryShiftProgramRepository(...programs),
        },
        {
          token: ShiftDayCorrectionRepository,
          useValue: new InMemoryShiftDayCorrectionRepository(),
        },
        { token: Clock, useValue: new FixedClock(NOW) },
      ],
    );
  }

  afterEach(async () => {
    await testApp.app.close();
  });

  async function send(
    method: Method,
    path: string,
    body?: object,
    role = Role.FactoryManager,
  ) {
    const response = await request(testApp.app.getHttpServer())
      [method](path)
      .set('Authorization', await testApp.bearerFor(role))
      .send(body);
    return response as Omit<typeof response, 'body'> & { body: unknown };
  }

  const define = (changes: object = {}) =>
    send('post', '/api/shift-programs', { ...aProgram, ...changes });
  const days = (query: string) =>
    send('get', `/api/shift-calendar/days?${query}`);
  const recent = (query: string) =>
    send('get', `/api/shift-calendar/recent-shifts${query}`);
  const correct = (body: object, date = TODAY) =>
    send('put', `/api/shift-calendar/days/${date}`, body);

  it.each(PLANNER_ROUTES)(
    '%s %s admits the shift planners alone',
    async (...route) => {
      await start(everyDay());

      for (const role of SHIFT_PLANNER_ROLES) {
        const [method, path, body] = route;
        const { status } = await send(method, path, body, role);
        expect([role, [401, 403, 500].includes(status)]).toEqual([role, false]);
      }
      for (const role of OUTSIDERS) {
        const [method, path, body] = route;
        const { status } = await send(method, path, body, role);
        expect([role, status]).toEqual([role, 403]);
      }
    },
  );

  it.each(CALENDAR_READS)('get %s admits every role', async (path) => {
    await start(everyDay());

    for (const role of Object.values(Role)) {
      const { status } = await send('get', path, undefined, role);
      expect([role, status]).toEqual([role, 200]);
    }
  });

  describe('programs', () => {
    it('one is defined, listed, edited and cancelled', async () => {
      await start();

      const defined = await define();
      const { id } = defined.body as { id: string };
      const listed = await send('get', '/api/shift-programs');
      const edited = await send('put', `/api/shift-programs/${id}`, {
        ...aProgram,
        name: 'شیفت ۲',
      });
      const relisted = await send('get', '/api/shift-programs');
      const cancelled = await send('delete', `/api/shift-programs/${id}`);
      const emptied = await send('get', '/api/shift-programs');

      expect(defined.status).toBe(201);
      expect(defined.body).toEqual({ id: expect.any(String) as unknown });
      expect(listed.body).toEqual([{ id, ...aProgram, status: 'not_started' }]);
      expect(edited.status).toBe(204);
      expect(relisted.body).toMatchObject([{ name: 'شیفت 2' }]);
      expect(cancelled.status).toBe(204);
      expect(emptied.body).toEqual([]);
    });

    it.each<[string, string, object]>([
      ['an unknown property', 'color', { color: 'red' }],
      ['a blank name', 'name', { name: ' '.repeat(3) }],
      ['a name over 100 characters', 'name', { name: 'ا'.repeat(101) }],
      // 51 characters to a reader, 102 to the name's own limit.
      ['a name too long in UTF-16', 'name', { name: '😀'.repeat(51) }],
      ['a name with a NUL', 'name', { name: 'برنامه\u0000' }],
      ['another kind', 'kind', { kind: 'weekly' }],
      ['no cycle day', 'cycleDays', { cycleDays: 0, days: [] }],
      [
        'more than 366 cycle days',
        'cycleDays',
        {
          cycleDays: 367,
          days: Array.from({ length: 367 }, () => ({ shifts: [] })),
        },
      ],
      ['fewer days than its cycle', 'days', { cycleDays: 3 }],
      ['more days than its cycle', 'days', { cycleDays: 1 }],
      ['a day that is nothing', 'days', { days: [null, { shifts: [] }] }],
      [
        'a shift that is nothing',
        'days',
        { cycleDays: 1, days: [{ shifts: [null] }] },
      ],
      [
        'a start with seconds',
        'startsAt',
        { startsAt: '2026-01-02T02:30:15Z' },
      ],
      ['a start without a zone', 'startsAt', { startsAt: '2026-01-02T02:30' }],
      ['a start on no date', 'startsAt', { startsAt: '2026-02-30T02:30:00Z' }],
      ['a start far away', 'startsAt', { startsAt: '9000-01-01T02:30:00Z' }],
      ...['6:00', '24:00', '06:60', '06:00:00', ''].map(
        (from): [string, string, object] => [
          `a shift from "${from}"`,
          'days',
          { cycleDays: 1, days: [{ shifts: [{ ...MORNING, from }] }] },
        ],
      ),
      [
        'a blank shift name',
        'days',
        { cycleDays: 1, days: [{ shifts: [{ ...MORNING, name: ' ' }] }] },
      ],
      [
        'a NUL in a shift name',
        'days',
        {
          cycleDays: 1,
          days: [{ shifts: [{ ...MORNING, name: 'صبح\u0000' }] }],
        },
      ],
      [
        'a shift name over 50 characters',
        'days',
        {
          cycleDays: 1,
          days: [{ shifts: [{ ...MORNING, name: 'ا'.repeat(51) }] }],
        },
      ],
    ])('one with %s is a validation error on %s', async (_, field, changes) => {
      await start();

      const { status, body } = await define(changes);

      expect(status).toBe(400);
      expect(body).toMatchObject({
        type: `${PROBLEMS}validation-error`,
        errors: [{ field }],
      });
    });

    it('names are measured after trimming', async () => {
      await start();

      const { status } = await define({
        name: ` ${'ا'.repeat(100)} `,
        cycleDays: 1,
        days: [{ shifts: [{ ...MORNING, name: ` ${'ا'.repeat(50)} ` }] }],
      });

      expect(status).toBe(201);
    });

    it('overlapping shifts are named, with their cycle day', async () => {
      await start();

      const { status, body } = await define({
        days: [
          { shifts: [] },
          { shifts: [NIGHT, { ...MORNING, to: '19:00' }] },
        ],
      });

      expect(status).toBe(400);
      expect(body).toEqual({
        type: `${PROBLEMS}shifts-overlap`,
        title: 'Shifts Overlap',
        status: 400,
        detail: 'شیفت های "صبح" و "شب" روز 2 روی هم افتاده اند',
        dayIndex: 2,
        first: 'صبح',
        second: 'شب',
      });
    });

    it('a shift past the end of its day is named, with its cycle day', async () => {
      await start();

      const { status, body } = await define({
        cycleDays: 1,
        days: [{ shifts: [{ name: 'شب', from: '02:00', to: '08:00' }] }],
      });

      expect(status).toBe(400);
      expect(body).toEqual({
        type: `${PROBLEMS}shift-outside-day`,
        title: 'Shift Outside Day',
        status: 400,
        detail: 'شیفت "شب" از پایان روز می گذرد',
        dayIndex: 1,
        shift: 'شب',
      });
    });

    it('a start before the current shift ends is a conflict', async () => {
      await start(everyDay());

      const { status, body } = await define({
        startsAt: '2026-01-01T02:30:00Z',
      });

      expect(status).toBe(409);
      expect(body).toEqual({
        type: `${PROBLEMS}shift-program-starts-too-early`,
        title: 'Shift Program Starts Too Early',
        status: 409,
        detail: 'برنامه جدید نمی تواند پیش از پایان شیفت در جریان شروع شود',
      });
    });

    it.each<[string, Method, object | undefined]>([
      ['editing', 'put', aProgram],
      ['cancelling', 'delete', undefined],
    ])('%s a started one is a conflict', async (_, method, body) => {
      const started = everyDay();
      await start(started);
      const programId = started.id.asString();

      const response = await send(
        method,
        `/api/shift-programs/${programId}`,
        body,
      );

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        type: `${PROBLEMS}shift-program-already-started`,
        title: 'Shift Program Already Started',
        status: 409,
        detail: 'برنامه ای که شروع شده قابل ویرایش یا لغو نیست',
        programId,
      });
    });

    it('an unknown one is a 404, a malformed id a 400', async () => {
      await start();

      const unknown = await send('delete', `/api/shift-programs/${UNKNOWN_ID}`);
      const malformed = await send('delete', '/api/shift-programs/abc');

      expect(unknown.status).toBe(404);
      expect(unknown.body).toMatchObject({
        type: `${PROBLEMS}entity-not-found`,
      });
      expect(malformed.status).toBe(400);
    });
  });

  describe('days', () => {
    it('each has its bounds, program and segments', async () => {
      await start(everyDay());

      const { status, body } = await days(`from=${TODAY}&to=${TODAY}`);

      expect(status).toBe(200);
      expect(body).toEqual([
        {
          date: '1404/10/11',
          startsAt: '2026-01-01T02:30:00.000Z',
          endsAt: NEXT_MORNING,
          programName: 'روزانه',
          corrected: false,
          segments: [
            {
              ...MORNING,
              startsAt: '2026-01-01T02:30:00.000Z',
              endsAt: '2026-01-01T14:30:00.000Z',
              closedGap: false,
            },
            {
              ...NIGHT,
              startsAt: '2026-01-01T14:30:00.000Z',
              endsAt: NEXT_MORNING,
              closedGap: false,
            },
          ],
        },
      ]);
    });

    it('are read as if a program did not exist', async () => {
      const only = everyDay();
      await start(only);

      const { body } = await days(
        `from=${TODAY}&to=${TODAY}&withoutProgramId=${only.id.asString()}`,
      );

      expect(body).toEqual([]);
    });

    it('62 at most are given', async () => {
      await start(everyDay());

      const most = await days('from=2026-01-01&to=2026-03-03');
      const tooMany = await days('from=2026-01-01&to=2026-03-04');

      expect(most.body).toHaveLength(62);
      expect(tooMany.status).toBe(400);
      expect(tooMany.body).toMatchObject({ errors: [{ field: 'to' }] });
    });

    it.each([
      ['from', `to=${TODAY}`],
      ['to', `from=${TODAY}`],
      ['from', `from=2026-02-30&to=2026-03-01`],
      ['to', `from=${TODAY}&to=1404/10/11`],
      ['to', `from=${TODAY}&to=2025-12-31`],
      ['from', `from=9000-01-01&to=9000-01-01`],
      ['withoutProgramId', `from=${TODAY}&to=${TODAY}&withoutProgramId=x`],
      ['page', `from=${TODAY}&to=${TODAY}&page=1`],
    ])('a wrong %s is a validation error: %s', async (field, query) => {
      await start(everyDay());

      const { status, body } = await days(query);

      expect(status).toBe(400);
      expect(
        (body as { errors: { field: string }[] }).errors.map(
          (error) => error.field,
        ),
      ).toContain(field);
    });
  });

  describe('the current shift', () => {
    it('is the running one', async () => {
      await start(everyDay());

      const { status, body } = await send('get', '/api/shift-calendar/current');

      expect(status).toBe(200);
      expect(body).toEqual({
        date: '1404/10/11',
        ...MORNING,
        startsAt: '2026-01-01T02:30:00.000Z',
        endsAt: '2026-01-01T14:30:00.000Z',
      });
    });

    it('is a JSON null, not an empty body, when there is none', async () => {
      await start();

      const response = await send('get', '/api/shift-calendar/current');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.text).toBe('null');
    });
  });

  describe('recent shifts', () => {
    it('are those the preset means now', async () => {
      await start(everyDay());

      const { status, body } = await recent('?preset=current');

      expect(status).toBe(200);
      expect(body).toEqual([{ date: '1404/10/11', name: 'صبح' }]);
    });

    it.each([
      ['previous-day', '1404/10/10'],
      ['previous-week', '1404/10/04'],
      ['previous-month', '1404/09/29'],
    ])('for %s reach back to %s', async (preset, first) => {
      await start(everyDay());

      const { status, body } = await recent(`?preset=${preset}`);

      expect(status).toBe(200);
      expect((body as object[])[0]).toEqual({ date: first, name: 'صبح' });
    });

    it.each([
      ['a preset that was removed', '?preset=today'],
      ['an unknown preset', '?preset=tomorrow'],
      ['no preset', ''],
    ])('with %s is a validation error on preset', async (_, query) => {
      await start(everyDay());

      const { status, body } = await recent(query);

      expect(status).toBe(400);
      expect(body).toMatchObject({
        type: `${PROBLEMS}validation-error`,
        errors: [{ field: 'preset' }],
      });
    });
  });

  describe('correcting a day', () => {
    it('changes how the day reads', async () => {
      await start(everyDay());

      const corrected = await correct({
        startsAt: '2026-01-01T02:30:00Z',
        shifts: [MORNING],
      });
      const { body } = await send(
        'get',
        `/api/shift-calendar/days?from=${TODAY}&to=${TODAY}`,
      );

      expect(corrected.status).toBe(204);
      expect(body).toMatchObject([
        {
          corrected: true,
          segments: [
            { ...MORNING, closedGap: false },
            { name: 'تعطیل', from: '18:00', to: '06:00', closedGap: true },
          ],
        },
      ]);
    });

    it.each<[string, string, object, string]>([
      ['no shifts at all', 'shifts', {}, TODAY],
      [
        'a malformed time',
        'shifts',
        { shifts: [{ ...MORNING, to: '18' }] },
        TODAY,
      ],
      ['an unknown property', 'reason', { shifts: [], reason: 'برق' }, TODAY],
      [
        'a start that is no instant',
        'startsAt',
        { shifts: [], startsAt: 'x' },
        TODAY,
      ],
      [
        'a start that is null',
        'startsAt',
        { shifts: [], startsAt: null },
        TODAY,
      ],
      ['a date that does not exist', 'date', { shifts: [] }, '2026-02-30'],
    ])('with %s is a validation error on %s', async (_, field, body, date) => {
      await start(everyDay());

      const response = await correct(body, date);

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ errors: [{ field }] });
    });

    it('a refusal of its shifts names the Jalali date', async () => {
      await start(everyDay());

      const overlap = await correct({
        shifts: [MORNING, { ...NIGHT, from: '17:00' }],
      });
      const outside = await correct({
        shifts: [{ name: 'شب', from: '02:00', to: '08:00' }],
      });

      expect(overlap.status).toBe(400);
      expect(overlap.body).toEqual({
        type: `${PROBLEMS}shifts-overlap`,
        title: 'Shifts Overlap',
        status: 400,
        detail: 'شیفت های "صبح" و "شب" روز 1404/10/11 روی هم افتاده اند',
        date: '1404/10/11',
        first: 'صبح',
        second: 'شب',
      });
      expect(outside.status).toBe(400);
      expect(outside.body).toMatchObject({
        type: `${PROBLEMS}shift-outside-day`,
        date: '1404/10/11',
        shift: 'شب',
      });
    });

    it('that would change the running shift is a conflict', async () => {
      await start(everyDay());

      const { status, body } = await correct({ shifts: [NIGHT] });

      expect(status).toBe(409);
      expect(body).toEqual({
        type: `${PROBLEMS}current-shift-cannot-be-corrected`,
        title: 'Current Shift Cannot Be Corrected',
        status: 409,
        detail: 'شیفت در جریان تا پایان آن قابل اصلاح نیست',
      });
    });

    it('that no program covers is a 404', async () => {
      await start(everyDay());

      const { status, body } = await correct({ shifts: [] }, '2025-12-19');

      expect(status).toBe(404);
      expect(body).toEqual({
        type: `${PROBLEMS}shift-day-not-found`,
        title: 'Shift Day Not Found',
        status: 404,
        detail: 'برای این تاریخ برنامه شیفتی وجود ندارد',
        date: '1404/09/28',
      });
    });
  });
});
