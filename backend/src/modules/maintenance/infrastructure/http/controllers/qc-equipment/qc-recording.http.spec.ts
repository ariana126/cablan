import { Role } from '@framework/domain';
import {
  SignedInTestApp,
  signedInTestApp,
} from '@framework/infrastructure/http/support/signed-in-test-app';
import { RecordQcExecutionCommand } from '@maintenance/application/commands/record-qc-execution/record-qc-execution.command';
import { QcExecutionsRecording } from '@maintenance/application/commands/record-qc-executions/qc-executions-recording.result';
import { RecordQcExecutionsCommand } from '@maintenance/application/commands/record-qc-executions/record-qc-executions.command';
import { Module } from '@nestjs/common';
import { CommandHandler, CqrsModule, ICommandHandler } from '@nestjs/cqrs';
import request from 'supertest';

import { QcEquipmentController } from './qc-equipment.controller';

const EQUIPMENT = '550e8400-e29b-41d4-a716-446655440000';
const DIMENSIONAL = '6f1c1e9a-2b7e-4c1d-9f3e-0a1b2c3d4e5f';
const VISUAL = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed';
const SUBMISSION = '7d444840-9dc0-41a6-9b1c-1e2ab0e4b0a5';
const ONE = `/api/qc-equipment/${EQUIPMENT}/activities/${DIMENSIONAL}/executions`;
const SEVERAL = `/api/qc-equipment/${EQUIPMENT}/executions`;

/** The results the commands reaching a handler carried. */
const received: unknown[] = [];

@CommandHandler(RecordQcExecutionCommand)
class OneRecorded implements ICommandHandler<
  RecordQcExecutionCommand,
  { id: string }
> {
  execute(command: RecordQcExecutionCommand): Promise<{ id: string }> {
    received.push(command.result);
    return Promise.resolve({ id: SUBMISSION });
  }
}

@CommandHandler(RecordQcExecutionsCommand)
class SeveralRecorded implements ICommandHandler<
  RecordQcExecutionsCommand,
  QcExecutionsRecording
> {
  execute(command: RecordQcExecutionsCommand): Promise<QcExecutionsRecording> {
    received.push(command.activities.map((activity) => activity.result));
    return Promise.resolve({ results: [] });
  }
}

@Module({
  imports: [CqrsModule.forRoot()],
  controllers: [QcEquipmentController],
  providers: [OneRecorded, SeveralRecorded],
})
class QcEquipmentHttpModule {}

/** The body of a validation problem naming exactly `fields`. */
const refusedOn = (...fields: string[]) => ({
  type: expect.stringMatching(/\/validation-error$/) as unknown,
  errors: fields.map((field) => expect.objectContaining({ field }) as unknown),
});

// The two recording routes at their HTTP edge: the result a body carries, and
// which bodies are refused before any handler runs.
describe('recording QC executions over HTTP', () => {
  let sut: SignedInTestApp;

  beforeAll(async () => {
    sut = await signedInTestApp([QcEquipmentHttpModule]);
  });

  afterAll(async () => {
    await sut.app.close();
  });

  beforeEach(() => {
    received.length = 0;
  });

  async function send(route: string, body: object) {
    return request(sut.app.getHttpServer())
      .post(route)
      .set('Authorization', await sut.bearerFor(Role.QcInspector))
      .send(body);
  }

  const one = (fields: object) =>
    send(ONE, { trackingNumber: 'TR-100', ...fields });

  const several = (...activities: object[]) =>
    send(SEVERAL, {
      submissionId: SUBMISSION,
      trackingNumber: 'TR-100',
      activities,
    });

  it('takes a record sent without a result as `ok`', async () => {
    const response = await one({});

    expect(response.status).toBe(201);
    expect(received).toEqual(['ok']);
  });

  it('takes the result of a single record', async () => {
    await one({ result: 'issue', notes: 'خراش' });

    expect(received).toEqual(['issue']);
  });

  it('takes the result of each activity of a submission, `ok` when absent', async () => {
    const response = await several(
      { activityId: DIMENSIONAL, result: 'issue', notes: 'خراش' },
      { activityId: VISUAL },
    );

    expect(response.status).toBe(200);
    expect(received).toEqual([['issue', 'ok']]);
  });

  it('keeps notes allowed with `ok`', async () => {
    const response = await one({ result: 'ok', notes: 'قطر در حد مجاز' });

    expect(response.status).toBe(201);
  });

  it('keeps blank notes allowed with `ok`', async () => {
    const response = await one({ result: 'ok', notes: '  ' });

    expect(response.status).toBe(201);
  });

  it('refuses an unknown result', async () => {
    const response = await one({ result: 'bad' });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject(refusedOn('result'));
    expect(received).toEqual([]);
  });

  it.each([
    ['absent', {}],
    ['null', { notes: null }],
    ['blank', { notes: '  \n ' }],
  ])('refuses an issue whose notes are %s', async (_label, notes) => {
    const response = await one({ result: 'issue', ...notes });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject(refusedOn('notes'));
    expect(received).toEqual([]);
  });

  it('refuses the whole submission, naming each issue without notes', async () => {
    const response = await several(
      { activityId: DIMENSIONAL, result: 'issue', notes: '  \n ' },
      { activityId: VISUAL, result: 'issue' },
    );

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject(
      refusedOn('activities.0.notes', 'activities.1.notes'),
    );
    expect(received).toEqual([]);
  });

  it('names both a missing issue note and another fault of the activities', async () => {
    const response = await several(
      { activityId: 'not-an-id' },
      { activityId: VISUAL, result: 'issue' },
    );

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject(
      refusedOn('activities', 'activities.1.notes'),
    );
    expect(received).toEqual([]);
  });

  it('still names other faults of the activities as `activities`', async () => {
    const response = await several({ activityId: 'not-an-id' });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject(refusedOn('activities'));
  });
});
