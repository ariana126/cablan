import { UnitOfWork } from '@framework/application';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import {
  DisplayNameProvider,
  Identity,
  Role,
  UserRoleProvider,
} from '@framework/domain';
import {
  Global,
  INestApplication,
  Module,
  ModuleMetadata,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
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
  [Role.Treasurer]: '00000000-0000-4000-8000-000000000010',
};

function roleOf(userId: Identity): Role | null {
  const found = Object.entries(USER_IDS).find(
    ([, id]) => id === userId.asString(),
  );
  return found ? (found[0] as Role) : null;
}

class StubUserRoleProvider extends UserRoleProvider {
  getRole(userId: Identity): Promise<Role | null> {
    return Promise.resolve(roleOf(userId));
  }
}

/** Names each signed-in user after their role: `user <role>`. */
export function testUsernameOf(role: Role): string {
  return `user ${role}`;
}

class StubDisplayNameProvider extends DisplayNameProvider {
  getName(userId: Identity): Promise<string> {
    const role = roleOf(userId);
    return role === null
      ? Promise.reject(new Error(`No test user ${userId.asString()}`))
      : Promise.resolve(testUsernameOf(role));
  }
}

@Global()
@Module({
  providers: [
    { provide: UserRoleProvider, useClass: StubUserRoleProvider },
    { provide: DisplayNameProvider, useClass: StubDisplayNameProvider },
  ],
  exports: [UserRoleProvider, DisplayNameProvider],
})
class StubIdentityModule {}

/** With no database, a unit of work runs its work at once (no transaction, no lock). */
@Global()
@Module({
  providers: [{ provide: UnitOfWork, useClass: ImmediateUnitOfWork }],
  exports: [UnitOfWork],
})
class ImmediateUnitOfWorkModule {}

/** A provider of the app replaced by a value, e.g. a store with no database. */
export interface ProviderOverride {
  readonly token: Parameters<TestingModuleBuilder['overrideProvider']>[0];
  readonly useValue: unknown;
}

/** An app under test, and a bearer token for a user of any role. */
export interface SignedInTestApp {
  readonly app: INestApplication<App>;
  bearerFor(role: Role): Promise<string>;
}

/**
 * For HTTP specs of a module, without a database: the real JWT and role
 * guards, a stub role lookup and display names (one user per role, named
 * `user <role>`), an immediate unit of work, and the app's own `configureApp()` (prefix, validation
 * pipe, problem-detail filter). `overrides` replace providers the imports
 * bind, such as a Prisma-backed store. Not wired into any module.
 */
export async function signedInTestApp(
  imports: NonNullable<ModuleMetadata['imports']>,
  overrides: readonly ProviderOverride[] = [],
): Promise<SignedInTestApp> {
  const config = ConfigModule.forRoot({
    isGlobal: true,
    ignoreEnvFile: true,
    load: [() => ({ JWT_SECRET: 'signed-in-test-app-secret' })],
  });
  const builder = Test.createTestingModule({
    imports: [
      config,
      ClockModule,
      AuthModule,
      StubIdentityModule,
      ImmediateUnitOfWorkModule,
      ...imports,
    ],
  });
  for (const { token, useValue } of overrides) {
    builder.overrideProvider(token).useValue(useValue);
  }
  const moduleRef = await builder.compile();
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
