import {
  ProformaStatusReader,
  ProformaStatusRow,
} from '@finance/application/service/proforma-status.reader';
import { DeliverySchedule } from '@finance/domain/value/delivery-schedule';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';

import {
  fromDateColumn,
  statusName,
  termsOf,
  toDelivery,
} from './proforma-status.mapper';

/**
 * The read side: every record's current status, terms, deliveries, active
 * obligations' total and (area 3) active conversions, in one query, and
 * (area 7) what return decisions in force put back into forecast on each, in
 * another, on `PrismaService`.
 */
@Injectable()
export class PrismaProformaStatusReader extends ProformaStatusReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async currentStatuses(): Promise<ProformaStatusRow[]> {
    const rows = await this.prisma.proformaStatusRecord.findMany({
      select: {
        reference: true,
        status: true,
        version: true,
        approvalDate: true,
        terms: { orderBy: { position: 'asc' } },
        deliveries: { orderBy: { number: 'asc' } },
        obligations: { where: { state: 'active' }, select: { amount: true } },
        conversions: {
          where: { undoneAt: null },
          select: {
            invoiceReference: true,
            invoiceAmount: true,
            surplus: true,
          },
        },
      },
    });
    const returned = await this.returnedTotals();
    return rows.map((row) => ({
      reference: row.reference,
      status: statusName(row.status),
      version: row.version,
      approvalDate: fromDateColumn(row.approvalDate),
      terms: termsOf(row.terms),
      deliveries: DeliverySchedule.of(
        row.deliveries.map((each) => toDelivery(each)),
      ),
      activeObligationsTotal: row.obligations.reduce(
        (total, obligation) => total + obligation.amount,
        0n,
      ),
      activeConversionSurplus: row.conversions.reduce(
        (total, conversion) => total + conversion.surplus,
        0n,
      ),
      returnedTotal: returned.get(row.reference) ?? 0n,
      activeConversions: row.conversions.map((conversion) => ({
        invoiceReference: conversion.invoiceReference,
        invoiceAmount: conversion.invoiceAmount,
      })),
    }));
  }

  /** By pro-forma: `ProformaStatus.returnedTotal`, off the decisions its transaction saved with it. */
  private async returnedTotals(): Promise<ReadonlyMap<string, bigint>> {
    const totals = await this.prisma.customerAccountReturnDecision.groupBy({
      by: ['proformaReference'],
      where: { undoneAt: null, forecastAmount: { not: null } },
      _sum: { forecastAmount: true },
    });
    return new Map(
      totals.flatMap(({ proformaReference, _sum: sum }) =>
        proformaReference === null
          ? []
          : [[proformaReference, sum.forecastAmount ?? 0n] as const],
      ),
    );
  }
}
