import {
  ProformaStatusReader,
  ProformaStatusRow,
} from '@finance/application/service/proforma-status.reader';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';

import { fromDateColumn, statusName } from './proforma-status.mapper';

/** The read side: every record's current status, in one query, on `PrismaService`. */
@Injectable()
export class PrismaProformaStatusReader extends ProformaStatusReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async currentStatuses(): Promise<ProformaStatusRow[]> {
    const rows = await this.prisma.proformaStatusRecord.findMany({
      select: { reference: true, status: true, approvalDate: true },
    });
    return rows.map((row) => ({
      reference: row.reference,
      status: statusName(row.status),
      approvalDate: fromDateColumn(row.approvalDate),
    }));
  }
}
