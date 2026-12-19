import { Role } from '@framework/domain';
import { ApplyToRelatedRecordsResolver } from '@framework/infrastructure';
import {
  SignedInTestApp,
  signedInTestApp,
} from '@framework/infrastructure/http/support/signed-in-test-app';
import { PmExecutionsRecording } from '@maintenance/application/commands/record-maintenance-executions/pm-item-recording-result';
import { RecordMaintenanceExecutionsCommand } from '@maintenance/application/commands/record-maintenance-executions/record-maintenance-executions.command';
import { PM_SCHEDULE_ROLES } from '@maintenance/domain/value/maintenance-roles';
import { Module } from '@nestjs/common';
import { CommandHandler, CqrsModule, ICommandHandler } from '@nestjs/cqrs';
import request from 'supertest';

import { EquipmentController } from './equipment.controller';

const EQUIPMENT = '550e8400-e29b-41d4-a716-446655440000';
const OIL_CHANGE = '6f1c1e9a-2b7e-4c1d-9f3e-0a1b2c3d4e5f';
const SUBMISSION = '7d444840-9dc0-41a6-9b1c-1e2ab0e4b0a5';
const ROUTE = `/api/equipment/${EQUIPMENT}/pm-executions`;

/** Answers every submission as nothing recorded — the HTTP edge is the subject. */
@CommandHandler(RecordMaintenanceExecutionsCommand)
class NothingRecorded implements ICommandHandler<
  RecordMaintenanceExecutionsCommand,
  PmExecutionsRecording
> {
  execute(): Promise<PmExecutionsRecording> {
    return Promise.resolve({ results: [] });
  }
}

@Module({
  imports: [CqrsModule.forRoot()],
  controllers: [EquipmentController],
  providers: [ApplyToRelatedRecordsResolver, NothingRecorded],
})
class EquipmentHttpModule {}

const OUTSIDE_PM_SCHEDULE = Object.values(Role).filter(
  (role) => !PM_SCHEDULE_ROLES.includes(role),
);

// `POST /equipment/:id/pm-executions` (issue #161) at its HTTP edge: who may
// send a submission, and which bodies are refused before any handler runs.
describe('POST /equipment/:id/pm-executions', () => {
  let sut: SignedInTestApp;

  beforeAll(async () => {
    sut = await signedInTestApp([EquipmentHttpModule]);
  });

  afterAll(async () => {
    await sut.app.close();
  });

  async function send(role: Role, body: object) {
    return request(sut.app.getHttpServer())
      .post(ROUTE)
      .set('Authorization', await sut.bearerFor(role))
      .send(body);
  }

  const aSubmission = {
    submissionId: SUBMISSION,
    items: [{ planItemId: OIL_CHANGE, notes: 'فیلتر هم عوض شد' }],
  };

  it.each(PM_SCHEDULE_ROLES)('answers 200 for %s', async (role) => {
    const response = await send(role, aSubmission);

    expect(response.status).toBe(200);
  });

  it.each(OUTSIDE_PM_SCHEDULE)(
    'answers 403 for roles outside PM_SCHEDULE_ROLES: %s',
    async (role) => {
      const response = await send(role, aSubmission);

      expect(response.status).toBe(403);
    },
  );

  it.each([
    ['an empty list', []],
    [
      'a repeated planItemId',
      [{ planItemId: OIL_CHANGE }, { planItemId: OIL_CHANGE }],
    ],
    [
      'more than 200 items',
      Array.from({ length: 201 }, (_, index) => ({
        planItemId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      })),
    ],
  ])('answers 400 on items for %s', async (_label, items) => {
    const response = await send(Role.PmInspector, {
      submissionId: SUBMISSION,
      items,
    });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      type: expect.stringMatching(/\/validation-error$/) as unknown,
      errors: [expect.objectContaining({ field: 'items' })],
    });
  });
});
