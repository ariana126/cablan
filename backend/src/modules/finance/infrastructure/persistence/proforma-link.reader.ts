import {
  ProformaLinkReader,
  ProformaLinkRow,
} from '@finance/application/service/proforma-link.reader';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

import { toLink } from './proforma-status.mapper';

/** (Area 7b) the pro-forma links in force, on `txHost.tx`: a write reads them inside its transaction, under its lock; a page reads them plainly. */
@Injectable()
export class PrismaProformaLinkReader extends ProformaLinkReader {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async inForce(): Promise<ProformaLinkRow[]> {
    const rows = await this.txHost.tx.proformaLinkRecord.findMany({
      where: { removedAt: null },
      include: { record: { select: { version: true } } },
      orderBy: [{ linkedAt: 'asc' }, { reference: 'asc' }],
    });
    return rows.map((row) => ({
      holder: row.reference,
      holderVersion: row.record.version,
      link: toLink(row),
    }));
  }
}
