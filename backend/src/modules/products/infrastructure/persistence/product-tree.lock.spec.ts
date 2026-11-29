import { Identity } from '@framework/domain';
import { PrismaService } from '@framework/infrastructure';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

import {
  PARENT_LOCK_NAMESPACE,
  PrismaProductTreeLock,
  STRUCTURE_LOCK_NAMESPACE,
} from './product-tree.lock';

/** A transaction host whose client notes each raw statement and its values. */
function recordingHost() {
  const statements: { sql: string; values: unknown[] }[] = [];
  const tx = {
    $executeRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
      statements.push({ sql: strings.join('?'), values });
      return Promise.resolve(0);
    },
  };
  const host = { tx } as unknown as TransactionHost<
    TransactionalAdapterPrisma<PrismaService>
  >;
  return { host, statements };
}

// The tree's locks are Postgres advisory locks in the two-key form
// `(namespace, key)`: that space never meets the one-key form the unit of
// work's own `runExclusively` keys use, and the structure lock and the
// parents' locks each have a namespace of their own, so no parent key can
// ever stand for the structure.
describe('PrismaProductTreeLock', () => {
  it('takes the structure lock in its own namespace, shared or exclusive', async () => {
    const { host, statements } = recordingHost();
    const sut = new PrismaProductTreeLock(host);

    await sut.lockStructureShared();
    await sut.lockStructureExclusive();

    expect(statements).toEqual([
      {
        sql: 'SELECT pg_advisory_xact_lock_shared(?::int4, ?::int4)',
        values: [STRUCTURE_LOCK_NAMESPACE, 0],
      },
      {
        sql: 'SELECT pg_advisory_xact_lock(?::int4, ?::int4)',
        values: [STRUCTURE_LOCK_NAMESPACE, 0],
      },
    ]);
  });

  it('takes each parent once, in sorted order, in the parents’ namespace', async () => {
    const { host, statements } = recordingHost();
    const sut = new PrismaProductTreeLock(host);
    const b = Identity.fromString('bbbbbbbb-0000-0000-0000-000000000000');
    const a = Identity.fromString('aaaaaaaa-0000-0000-0000-000000000000');

    await sut.lockParents([b, null, a, b]);

    expect(statements).toEqual(
      [
        'aaaaaaaa-0000-0000-0000-000000000000',
        'bbbbbbbb-0000-0000-0000-000000000000',
        'root',
      ].map((key) => ({
        sql: 'SELECT pg_advisory_xact_lock(?::int4, hashtext(?))',
        values: [PARENT_LOCK_NAMESPACE, key],
      })),
    );
  });

  it('keeps the two namespaces apart', () => {
    expect(PARENT_LOCK_NAMESPACE).not.toBe(STRUCTURE_LOCK_NAMESPACE);
  });
});
