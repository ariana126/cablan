import { RemoveInvoiceTermsCommand } from '@finance/application/commands/remove-invoice-terms/remove-invoice-terms.command';
import { SaveInvoiceTermsCommand } from '@finance/application/commands/save-invoice-terms/save-invoice-terms.command';
import { GetInvoiceQuery } from '@finance/application/queries/get-invoice/get-invoice.query';
import {
  InvoiceDetail,
  InvoiceListItem,
} from '@finance/application/queries/invoice.read-model';
import { ListInvoicesQuery } from '@finance/application/queries/list-invoices/list-invoices.query';
import { FINANCE_PROBLEMS } from '@finance/infrastructure/http/finance-problems';
import {
  accountRefusalResponse,
  RemoveInvoiceTermsConflictResponse,
  SalesDataUnavailableResponse,
  SalesInvoiceNotFoundResponse,
  SaveInvoiceTermsConflictResponse,
} from '@finance/infrastructure/http/finance-schemas';
import { FINANCE_ROLES } from '@framework/domain';
import {
  AuthenticatedUser,
  CurrentUser,
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  Roles,
  RolesGuard,
} from '@framework/infrastructure';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import {
  InvoiceDetailView,
  InvoiceListItemView,
  InvoiceListView,
} from './dto/invoice.view';
import {
  RemoveInvoiceTermsDto,
  SaveInvoiceTermsDto,
} from './dto/invoice-terms.dto';

const P = FINANCE_PROBLEMS;

/**
 * «فاکتورهای بدون پیش‌فاکتور» (finance area 3b): the sales invoices with a
 * part no pro-forma stands behind, read live from Nosa, and the settlement
 * terms entered for that part. Every write answers 204; the client then
 * reads the invoice again.
 */
@ApiTags('Finance')
@ApiBearerAuth()
@Controller('finance/invoices')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...FINANCE_ROLES)
@ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
@ApiForbiddenResponse({
  description: 'The signed-in user’s role may not do this',
})
@ApiServiceUnavailableResponse(SalesDataUnavailableResponse)
export class InvoiceController {
  private readonly logger = new Logger(InvoiceController.name);

  constructor(
    private readonly queryBus: QueryBus,
    private readonly commandBus: CommandBus,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'The invoices from the start date on with a part no pro-forma stands behind, and those with terms in force — newest first',
  })
  @ApiOkResponse({ type: InvoiceListView })
  async list(): Promise<InvoiceListView> {
    const items = await this.queryBus.execute<
      ListInvoicesQuery,
      InvoiceListItem[]
    >(new ListInvoicesQuery());
    return {
      items: this.logged(() =>
        items.map((item) => InvoiceListItemView.of(item)),
      ),
    };
  }

  @Get(':reference')
  @ApiOperation({
    summary:
      'One invoice without a pro-forma: its terms, obligations, history (newest first) and the pro-formas it may belong to',
  })
  @ApiOkResponse({ type: InvoiceDetailView })
  @ApiNotFoundResponse(SalesInvoiceNotFoundResponse)
  async detail(
    @Param('reference') reference: string,
  ): Promise<InvoiceDetailView> {
    const detail = await this.queryBus.execute<GetInvoiceQuery, InvoiceDetail>(
      new GetInvoiceQuery(reference),
    );
    return this.logged(() => InvoiceDetailView.ofDetail(detail));
  }

  @Put(':reference/settlement-terms')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Save the invoice’s settlement terms, firm obligations at once; a reason while terms are in force',
  })
  @ApiNoContentResponse({ description: 'Saved' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      P.proformaMoveReasonRequired,
      P.settlementTermsMultipleRemainders,
      P.invoiceTermDueBeforeInvoice,
      P.invoiceTermsTotalMismatch,
      P.settlementRemainderZero,
      P.settlementAmountZero,
    ),
  )
  @ApiNotFoundResponse(SalesInvoiceNotFoundResponse)
  @ApiConflictResponse(SaveInvoiceTermsConflictResponse)
  async saveTerms(
    @Param('reference') reference: string,
    @Body() body: SaveInvoiceTermsDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new SaveInvoiceTermsCommand(
        reference,
        body.expectedVersion,
        BigInt(body.expectedAmount),
        body.reason ?? null,
        body.terms.map((term) => term.toTerm()),
        actingUser.id,
      ),
    );
  }

  @Post(':reference/settlement-terms-removal')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Remove the invoice’s settlement terms, with a reason — also once Nosa has it no more',
  })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiBadRequestResponse(accountRefusalResponse(P.proformaMoveReasonRequired))
  @ApiNotFoundResponse(SalesInvoiceNotFoundResponse)
  @ApiConflictResponse(RemoveInvoiceTermsConflictResponse)
  async removeTerms(
    @Param('reference') reference: string,
    @Body() body: RemoveInvoiceTermsDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new RemoveInvoiceTermsCommand(
        reference,
        body.expectedVersion,
        body.reason ?? null,
        actingUser.id,
      ),
    );
  }

  /** An amount JSON cannot carry exactly is a 500, logged here. */
  private logged<T>(build: () => T): T {
    try {
      return build();
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
}
