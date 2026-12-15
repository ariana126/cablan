import { randomBytes } from 'node:crypto';

import { PrismaService } from '@framework/infrastructure';
import { migrationsBefore } from '@products/infrastructure/testing/migration-sql';

export type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

const ROLLED_BACK = 'scratch schema rolled back';

/** Runs one transaction in the scratch schema, committed at the end. */
export type InSchema = <T>(work: (tx: Tx) => Promise<T>) => Promise<T>;

/**
 * As `onSchemaBefore`, but committed, so several transactions meet in it: how
 * a migration takes its locks while an old instance still serves. The schema
 * is dropped at the end. The app's advisory locks are the database's, not the
 * schema's.
 */
export async function onSharedSchemaBefore(
  prisma: PrismaService,
  migration: string,
  work: (inSchema: InSchema) => Promise<void>,
): Promise<void> {
  const schema = `scratch_${randomBytes(6).toString('hex')}`;
  const inSchema: InSchema = (inTransaction) =>
    prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
        return inTransaction(tx);
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  await prisma.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  try {
    for (const sql of migrationsBefore(migration)) {
      await inSchema((tx) => tx.$executeRawUnsafe(sql));
    }
    await work(inSchema);
  } finally {
    await prisma.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
  }
}

/**
 * Runs `work` in a scratch schema holding every migration before `migration`,
 * all in one transaction rolled back at the end: a data migration meets the
 * schema it ran on and only the case's rows, and nothing of the test stack's
 * database is touched.
 */
export async function onSchemaBefore(
  prisma: PrismaService,
  migration: string,
  work: (tx: Tx) => Promise<void>,
): Promise<void> {
  const schema = `scratch_${randomBytes(6).toString('hex')}`;
  const run = prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
      for (const sql of migrationsBefore(migration)) {
        await tx.$executeRawUnsafe(sql);
      }
      await work(tx);
      throw new Error(ROLLED_BACK);
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
  await expect(run).rejects.toThrow(ROLLED_BACK);
}
