import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Put,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { SeedInvoicesDto, SeedProformasDto } from './dto/seed-proformas.dto';
import { SetStartDateDto } from './dto/set-start-date.dto';
import { InMemorySalesDocuments } from './in-memory-sales-documents';
import { SettableFinanceStartDates } from './settable-finance-start-dates';

// Test-harness plumbing, like framework's `TestingController`: it mounts only
// under NODE_ENV=test with finance on (see AppModule), asks for no sign-in,
// and is called by nothing but an external test runner. It stands in for
// Nosa, which no test reaches (ADR 0012).
@SkipThrottle()
@ApiTags('Testing')
@Controller('testing/finance')
export class FinanceTestingController {
  constructor(
    private readonly salesDocuments: InMemorySalesDocuments,
    private readonly startDates: SettableFinanceStartDates,
  ) {}

  @Post('proformas')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Replace the pro-formas the in-memory sales data holds',
  })
  @ApiNoContentResponse()
  seedProformas(@Body() body: SeedProformasDto): void {
    this.salesDocuments.replaceWith(
      body.proformas.map((proforma) => ({
        series: proforma.series,
        number: proforma.number,
        date: proforma.date,
        validUntil: proforma.validUntil,
        customer:
          proforma.customer === null
            ? null
            : {
                detailCode: proforma.customer.detailCode,
                name: proforma.customer.name,
              },
        finalAmount: BigInt(proforma.finalAmount),
        paymentMethod: proforma.paymentMethod ?? null,
        description: proforma.description ?? null,
      })),
    );
  }

  @Post('invoices')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Replace the sales invoices the in-memory sales data holds',
  })
  @ApiNoContentResponse()
  seedInvoices(@Body() body: SeedInvoicesDto): void {
    this.salesDocuments.replaceInvoicesWith(
      body.invoices.map((invoice) => ({
        number: invoice.number,
        date: invoice.date,
        totalAmount: BigInt(invoice.totalAmount),
        lines: invoice.lines.map((line) => ({
          proformaNumber: line.proformaNumber,
          amount: BigInt(line.amount),
        })),
      })),
    );
  }

  @Put('start-date')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Move finance’s start date' })
  @ApiNoContentResponse()
  setStartDate(@Body() body: SetStartDateDto): void {
    this.startDates.replaceWith(FinanceStartDate.fromString(body.date));
  }
}
