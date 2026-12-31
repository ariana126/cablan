import { Role } from '@framework/domain';
import {
  SignedInTestApp,
  signedInTestApp,
} from '@framework/infrastructure/http/support/signed-in-test-app';
import { GetQcDashboardQuery } from '@maintenance/application/queries/get-qc-dashboard/get-qc-dashboard.query';
import { GetQcExecutionHistoryQuery } from '@maintenance/application/queries/get-qc-execution-history/get-qc-execution-history.query';
import { Module } from '@nestjs/common';
import { CqrsModule, IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import request from 'supertest';

import { QcExecutionController } from './qc-execution.controller';

const DASHBOARD = '/api/qc-executions/dashboard';
const SEARCH = '/api/qc-executions/search';
const SHIFT = { date: '1405/07/02', name: 'صبح' };

/** The criteria of the queries reaching a handler. */
const received: unknown[] = [];

@QueryHandler(GetQcDashboardQuery)
class DashboardRead implements IQueryHandler<GetQcDashboardQuery> {
  execute(query: GetQcDashboardQuery): Promise<object> {
    received.push(query.criteria);
    return Promise.resolve({});
  }
}

@QueryHandler(GetQcExecutionHistoryQuery)
class HistoryRead implements IQueryHandler<GetQcExecutionHistoryQuery> {
  execute(query: GetQcExecutionHistoryQuery): Promise<object> {
    received.push(query.criteria);
    return Promise.resolve({ executions: [], counts: [] });
  }
}

@Module({
  imports: [CqrsModule.forRoot()],
  controllers: [QcExecutionController],
  providers: [DashboardRead, HistoryRead],
})
class QcExecutionHttpModule {}

const nothingAsked = {
  from: null,
  to: null,
  shifts: null,
  equipmentId: null,
  activityId: null,
  performedById: null,
  trackingNumber: null,
};

// The two POSTed reads at their HTTP edge: who may read, what a body carries to
// its query, and which bodies are refused before any handler runs.
describe('reading QC executions over HTTP', () => {
  let sut: SignedInTestApp;

  beforeAll(async () => {
    sut = await signedInTestApp([QcExecutionHttpModule]);
  });

  afterAll(async () => {
    await sut.app.close();
  });

  beforeEach(() => {
    received.length = 0;
  });

  async function send(route: string, body: object, role = Role.Management) {
    return request(sut.app.getHttpServer())
      .post(route)
      .set('Authorization', await sut.bearerFor(role))
      .send(body);
  }

  it('gives the Inspection Manager the dashboard with nothing asked', async () => {
    const response = await send(DASHBOARD, {});

    expect(response.status).toBe(200);
    expect(received).toEqual([{ ...nothingAsked, preset: null }]);
  });

  it('gives the Inspection Manager the records of some shifts', async () => {
    const response = await send(SEARCH, { shifts: [SHIFT] });

    expect(response.status).toBe(200);
    expect(received).toEqual([{ ...nothingAsked, shifts: [SHIFT] }]);
  });

  it('carries the preset and the range to the dashboard’s query', async () => {
    await send(DASHBOARD, {
      preset: 'previous-week',
      from: '2026-09-23T04:30:00.000Z',
      to: '2026-09-23T16:30:00.000Z',
      trackingNumber: 'TR-1',
    });

    expect(received).toEqual([
      {
        ...nothingAsked,
        preset: 'previous-week',
        from: new Date('2026-09-23T04:30:00.000Z'),
        to: new Date('2026-09-23T16:30:00.000Z'),
        trackingNumber: 'TR-1',
      },
    ]);
  });

  it.each([null, ''])('takes a field sent as %j as not sent', async (blank) => {
    const response = await send(DASHBOARD, {
      from: blank,
      to: blank,
      equipmentId: blank,
      activityId: blank,
      performedById: blank,
      preset: blank,
      shifts: null,
      trackingNumber: null,
    });

    expect(response.status).toBe(200);
    expect(received).toEqual([{ ...nothingAsked, preset: null }]);
  });

  it('keeps an empty list of shifts, which matches nothing', async () => {
    await send(SEARCH, { shifts: [] });

    expect(received).toEqual([{ ...nothingAsked, shifts: [] }]);
  });

  it.each([DASHBOARD, SEARCH])(
    'refuses the QC inspector on %s',
    async (route) => {
      const response = await send(route, {}, Role.QcInspector);

      expect(response.status).toBe(403);
      expect(received).toEqual([]);
    },
  );

  it.each(['/api/qc-executions', DASHBOARD])(
    'no longer answers GET %s',
    async (route) => {
      const response = await request(sut.app.getHttpServer())
        .get(route)
        .set('Authorization', await sut.bearerFor(Role.Management));

      expect(response.status).toBe(404);
    },
  );

  it.each<[string, string, string, object]>([
    [
      'more than 400 shifts',
      'shifts',
      SEARCH,
      { shifts: Array.from({ length: 401 }, () => SHIFT) },
    ],
    [
      'a date not written as the calendar writes it',
      'shifts',
      SEARCH,
      { shifts: [{ ...SHIFT, date: '1405-07-02' }] },
    ],
    [
      'a shift without a name',
      'shifts',
      DASHBOARD,
      { shifts: [{ ...SHIFT, name: '' }] },
    ],
    ['a list as a shift', 'shifts', DASHBOARD, { shifts: [[]] }],
    ['a preset that isn’t one', 'preset', DASHBOARD, { preset: 'today' }],
    ['the old period', 'period', DASHBOARD, { period: '24h' }],
    ['a preset on the records', 'preset', SEARCH, { preset: 'current' }],
  ])('refuses %s', async (_, field, route, body) => {
    const response = await send(route, body);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      errors: [expect.objectContaining({ field }) as unknown],
    });
    expect(received).toEqual([]);
  });
});
