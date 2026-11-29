import { Identity } from '@framework/domain';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';

/**
 * The product tree's advisory-lock namespaces, for Postgres' two-key form
 * `pg_advisory_xact_lock(namespace, key)`. That form never meets the one-key
 * form `UnitOfWork.runExclusively` uses, and the structure and the parents
 * each have a namespace of their own — so no parent's key can stand for the
 * structure, whatever its hash.
 */
export const STRUCTURE_LOCK_NAMESPACE = 2_026_112_801;
export const PARENT_LOCK_NAMESPACE = 2_026_112_802;

/** The one key of the structure lock in its namespace. */
const STRUCTURE_KEY = 0;

/**
 * `ProductTreeLock` as Postgres advisory locks on the caller's transaction,
 * released by Postgres at commit or rollback: the structure as one key,
 * taken shared or exclusive; each parent as `hashtext` of its id (`root` for
 * the root), exclusive, in sorted order so two callers never deadlock. Two
 * parents whose hashes collide only serialise needlessly. Every write takes
 * the structure first, so the parents' order never crosses it either.
 */
@Injectable()
export class PrismaProductTreeLock extends ProductTreeLock {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async lockStructureShared(): Promise<void> {
    await this.txHost.tx
      .$executeRaw`SELECT pg_advisory_xact_lock_shared(${STRUCTURE_LOCK_NAMESPACE}::int4, ${STRUCTURE_KEY}::int4)`;
  }

  async lockStructureExclusive(): Promise<void> {
    await this.txHost.tx
      .$executeRaw`SELECT pg_advisory_xact_lock(${STRUCTURE_LOCK_NAMESPACE}::int4, ${STRUCTURE_KEY}::int4)`;
  }

  async lockParents(parentIds: readonly (Identity | null)[]): Promise<void> {
    const keys = [
      ...new Set(parentIds.map((id) => id?.asString() ?? 'root')),
    ].toSorted((a, b) => a.localeCompare(b, 'en'));
    for (const key of keys) {
      await this.txHost.tx
        .$executeRaw`SELECT pg_advisory_xact_lock(${PARENT_LOCK_NAMESPACE}::int4, hashtext(${key}))`;
    }
  }
}
