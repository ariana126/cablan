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
 * obligations' total and (area 3) active conversions, in one query, on
 * `PrismaService`.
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
    return rows.map((row) => ({
      reference: row.reference,
      status: statusName(row.status),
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
      activeConversions: row.conversions.map((conversion) => ({
        invoiceReference: conversion.invoiceReference,
        invoiceAmount: conversion.invoiceAmount,
      })),
    }));
  }
}
