import { Identity, Role, UserRoleProvider } from '@framework/domain';
import {
  Global,
  INestApplication,
  Module,
  ModuleMetadata,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { App } from 'supertest/types';

import { configureApp } from '../../../../configure-app';
import { ClockModule } from '../../clock/clock.module';
import { AuthModule } from '../auth.module';

/** One signed-in user per role, by a fixed id. */
const USER_IDS: Readonly<Record<Role, string>> = {
  [Role.SystemAdmin]: '00000000-0000-4000-8000-000000000001',
  [Role.Management]: '00000000-0000-4000-8000-000000000002',
  [Role.QcInspector]: '00000000-0000-4000-8000-000000000003',
  [Role.Reporter]: '00000000-0000-4000-8000-000000000004',
  [Role.TechnicalManager]: '00000000-0000-4000-8000-000000000005',
  [Role.PmInspector]: '00000000-0000-4000-8000-000000000006',
  [Role.FactoryManager]: '00000000-0000-4000-8000-000000000007',
  [Role.SalesAccountant]: '00000000-0000-4000-8000-000000000008',
  [Role.SalesManager]: '00000000-0000-4000-8000-000000000009',
};

class StubUserRoleProvider extends UserRoleProvider {
  getRole(userId: Identity): Promise<Role | null> {
    const found = Object.entries(USER_IDS).find(
      ([, id]) => id === userId.asString(),
    );
    return Promise.resolve(found ? (found[0] as Role) : null);
  }
}

@Global()
@Module({
  providers: [{ provide: UserRoleProvider, useClass: StubUserRoleProvider }],
  exports: [UserRoleProvider],
})
class StubIdentityModule {}

/** An app under test, and a bearer token for a user of any role. */
export interface SignedInTestApp {
  readonly app: INestApplication<App>;
  bearerFor(role: Role): Promise<string>;
}

/**
 * For HTTP specs of a module, without a database: the real JWT and role
 * guards, a stub role lookup (one user per role), and the app's own
 * `configureApp()` (prefix, validation pipe, problem-detail filter). Not
 * wired into any module.
 */
export async function signedInTestApp(
  imports: NonNullable<ModuleMetadata['imports']>,
): Promise<SignedInTestApp> {
  const config = ConfigModule.forRoot({
    isGlobal: true,
    ignoreEnvFile: true,
    load: [() => ({ JWT_SECRET: 'signed-in-test-app-secret' })],
  });
  const moduleRef = await Test.createTestingModule({
    imports: [config, ClockModule, AuthModule, StubIdentityModule, ...imports],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  const jwt = app.get(JwtService);
  return {
    app,
    bearerFor: async (role) =>
      `Bearer ${await jwt.signAsync({ sub: USER_IDS[role] })}`,
  };
}
