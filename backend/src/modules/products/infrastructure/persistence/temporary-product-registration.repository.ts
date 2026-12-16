import { DomainEventDispatcher } from '@framework/application';
import { Identity } from '@framework/domain';
import {
  ModelDelegate,
  PrismaEntityRepository,
  PrismaService,
} from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { TemporaryProductRegistrationRepository } from '@products/domain/service/temporary-product-registration.repository';
import { TemporaryProductRegistration } from '@products/domain/temporary-product-registration.aggregate';

import {
  TemporaryProductRegistrationMapper,
  TemporaryProductRegistrationRecord,
} from './temporary-product-registration.mapper';

/**
 * The migration makes the one row; a truncated test stack has none, which
 * reads as `TemporaryProductRegistration.initial()` until it is saved.
 */
@Injectable()
export class PrismaTemporaryProductRegistrationRepository
  extends PrismaEntityRepository<
    TemporaryProductRegistration,
    TemporaryProductRegistrationRecord
  >
  implements TemporaryProductRegistrationRepository
{
  constructor(
    txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>,
    dispatcher: DomainEventDispatcher,
  ) {
    super(txHost, dispatcher);
  }

  async current(): Promise<TemporaryProductRegistration> {
    const stored = await this.find(
      Identity.fromString(TemporaryProductRegistration.ID),
    );
    return stored ?? TemporaryProductRegistration.initial();
  }

  protected delegate(): ModelDelegate<TemporaryProductRegistrationRecord> {
    return this.txHost.tx.temporaryProductRegistration;
  }

  protected toDomain(
    record: TemporaryProductRegistrationRecord,
  ): TemporaryProductRegistration {
    return TemporaryProductRegistrationMapper.toDomain(record);
  }

  protected toPersistence(
    entity: TemporaryProductRegistration,
  ): TemporaryProductRegistrationRecord {
    return TemporaryProductRegistrationMapper.toPersistence(entity);
  }
}
