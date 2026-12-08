import { Role } from '@framework/domain';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';

import { signedInTestApp } from '../support/signed-in-test-app';
import { FeatureFlags } from './feature-flags';
import { FeaturesModule } from './features.module';

describe('GET /api/features', () => {
  let app: INestApplication<App> | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it.each([true, false])(
    'tells a signed-in user of any role whether finance is on (%p)',
    async (finance) => {
      const sut = await signedInTestApp([
        FeaturesModule.register(
          FeatureFlags.fromEnvironment({ FINANCE_ENABLED: String(finance) }),
        ),
      ]);
      app = sut.app;

      const response = await request(app.getHttpServer())
        .get('/api/features')
        .set('Authorization', await sut.bearerFor(Role.PmInspector));

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ finance });
    },
  );

  it('is refused to a visitor who is not signed in', async () => {
    const sut = await signedInTestApp([
      FeaturesModule.register(FeatureFlags.fromEnvironment({})),
    ]);
    app = sut.app;

    const response = await request(app.getHttpServer()).get('/api/features');

    expect(response.status).toBe(401);
  });
});
