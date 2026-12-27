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

import {
  SeedProformaLinesDto,
  SetProformaLinesAvailabilityDto,
} from './dto/seed-proforma-lines.dto';
import { SeedInvoicesDto, SeedProformasDto } from './dto/seed-proformas.dto';
import { SeedReceiptsDto } from './dto/seed-receipts.dto';
import { SeedReturnsDto } from './dto/seed-returns.dto';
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

  @Post('proforma-lines')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Replace the pro-forma lines the in-memory sales data holds',
  })
  @ApiNoContentResponse()
  seedProformaLines(@Body() body: SeedProformaLinesDto): void {
    this.salesDocuments.replaceProformaLinesWith(
      body.lines.map((line) => ({
        proformaNumber: line.proformaNumber,
        kind: line.kind,
        title: line.title,
        goodsCode: line.goodsCode,
        goodsName: line.goodsName,
        quantity: line.quantity,
        unit: line.unit,
        unitPrice: BigInt(line.unitPrice),
        discount: BigInt(line.discount),
        tax: BigInt(line.tax),
        fare: BigInt(line.fare),
      })),
    );
  }

  @Put('proforma-lines-availability')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Make reading the pro-forma lines, and nothing else, fail or work again',
  })
  @ApiNoContentResponse()
  setProformaLinesAvailability(
    @Body() body: SetProformaLinesAvailabilityDto,
  ): void {
    this.salesDocuments.makeProformaLinesAvailable(body.available);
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
        customer: invoice.customer
          ? {
              detailCode: invoice.customer.detailCode,
              name: invoice.customer.name,
            }
          : null,
        lines: invoice.lines.map((line) => ({
          proformaNumber: line.proformaNumber,
          amount: BigInt(line.amount),
        })),
      })),
    );
  }

  @Post('receipts')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Replace the receipt lines and received cheques the in-memory sales data holds',
  })
  @ApiNoContentResponse()
  seedReceipts(@Body() body: SeedReceiptsDto): void {
    this.salesDocuments.replaceReceiptsWith(
      body.receipts.map((receipt) => ({
        voucherNumber: receipt.voucherNumber,
        date: receipt.date,
        customer: {
          detailCode: receipt.customer.detailCode,
          name: receipt.customer.name,
        },
        description: receipt.description,
        amount: BigInt(receipt.amount),
      })),
      body.cheques.map((cheque) => ({
        voucherNumber: cheque.voucherNumber,
        number: cheque.number,
        bank: cheque.bank,
        dueDate: cheque.dueDate,
        detailCode: cheque.detailCode,
        amount: BigInt(cheque.amount),
        moves: (cheque.moves ?? []).map(({ to, date }) => ({ to, date })),
      })),
    );
  }

  @Post('returns')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Replace the sales returns the in-memory sales data holds',
  })
  @ApiNoContentResponse()
  seedReturns(@Body() body: SeedReturnsDto): void {
    this.salesDocuments.replaceReturnsWith(
      body.returns.map((each) => ({
        number: each.number,
        date: each.date,
        customer:
          each.customer === null
            ? null
            : {
                detailCode: each.customer.detailCode,
                name: each.customer.name,
              },
        lines: each.lines.map((line) => ({
          invoiceNumber: line.invoiceNumber,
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
