import { AllocateReceiptToSalesCommand } from '@finance/application/commands/allocate-receipt-to-sales/allocate-receipt-to-sales.command';
import { SetAsideReceiptCommand } from '@finance/application/commands/set-aside-receipt/set-aside-receipt.command';
import { GetReceiptTriageHistoryQuery } from '@finance/application/queries/get-receipt-triage-history/get-receipt-triage-history.query';
import { ListReceiptTriageQuery } from '@finance/application/queries/list-receipt-triage/list-receipt-triage.query';
import {
  ReceiptTriageHistoryEntry,
  ReceiptTriageList,
} from '@finance/application/queries/receipt-triage.read-model';
import { FINANCE_PROBLEMS } from '@finance/infrastructure/http/finance-problems';
import {
  accountRefusalResponse,
  MalformedQueryResponse,
  receiptDecisionConflictResponse,
  ReceiptNotFoundResponse,
  SalesDataUnavailableResponse,
} from '@finance/infrastructure/http/finance-schemas';
import { RECEIPT_TRIAGE_ROLES } from '@framework/domain';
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
  Post,
  Query,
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

import { ReceiptDecisionDto } from './dto/receipt-decision.dto';
import {
  ReceiptTriageHistoryEntryView,
  ReceiptTriageListView,
} from './dto/receipt-triage.view';
import {
  ReceiptTriageHistoryQueryDto,
  ReceiptTriageQueryDto,
} from './dto/receipt-triage-query.dto';

const P = FINANCE_PROBLEMS;

/**
 * «دریافت پرداخت»: the treasurer decides what each customer receipt is for —
 * allocated to sales, or set aside. Sales has no route here, nor the
 * treasurer one anywhere else in finance.
 */
@ApiTags('Finance')
@ApiBearerAuth()
@Controller('finance/receipt-triage')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...RECEIPT_TRIAGE_ROLES)
@ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
@ApiForbiddenResponse({
  description: 'The signed-in user’s role may not do this',
})
export class ReceiptTriageController {
  private readonly logger = new Logger(ReceiptTriageController.name);

  constructor(
    private readonly queryBus: QueryBus,
    private readonly commandBus: CommandBus,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'The customers’ receipts from the start date on, with where their triage stands, newest first',
  })
  @ApiOkResponse({ type: ReceiptTriageListView })
  @ApiBadRequestResponse(MalformedQueryResponse)
  @ApiServiceUnavailableResponse(SalesDataUnavailableResponse)
  async list(
    @Query() query: ReceiptTriageQueryDto,
  ): Promise<ReceiptTriageListView> {
    const answer = await this.queryBus.execute<
      ListReceiptTriageQuery,
      ReceiptTriageList
    >(query.asQuery());
    try {
      return ReceiptTriageListView.of(answer);
    } catch (error) {
      // An amount beyond a JSON number: the exception filter logs nothing for a 500.
      this.logger.error(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  @Get('history')
  @ApiOperation({
    summary:
      'The decisions made on one receipt, newest first; none for one never decided on',
  })
  @ApiOkResponse({ type: ReceiptTriageHistoryEntryView, isArray: true })
  @ApiBadRequestResponse(MalformedQueryResponse)
  async history(
    @Query() query: ReceiptTriageHistoryQueryDto,
  ): Promise<ReceiptTriageHistoryEntryView[]> {
    const entries = await this.queryBus.execute<
      GetReceiptTriageHistoryQuery,
      ReceiptTriageHistoryEntry[]
    >(new GetReceiptTriageHistoryQuery(query.detailCode, query.receipt));
    return entries.map((entry) => ReceiptTriageHistoryEntryView.of(entry));
  }

  @Post('to-sales')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Allocate a receipt to sales — with a reason when it was set aside',
  })
  @ApiNoContentResponse({ description: 'Allocated to sales' })
  @ApiBadRequestResponse(accountRefusalResponse(P.proformaMoveReasonRequired))
  @ApiNotFoundResponse(ReceiptNotFoundResponse)
  @ApiConflictResponse(receiptDecisionConflictResponse(P.receiptAlreadyToSales))
  @ApiServiceUnavailableResponse(SalesDataUnavailableResponse)
  async allocateToSales(
    @Body() body: ReceiptDecisionDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new AllocateReceiptToSalesCommand(
        body.detailCode,
        body.version,
        body.receipt,
        body.givenReason(),
        actingUser.id,
      ),
    );
  }

  @Post('set-aside')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Set a receipt aside, with a reason — while sales has allocated nothing from it nor moved any to credit',
  })
  @ApiNoContentResponse({ description: 'Set aside' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      P.receiptHasSettlements,
      P.proformaMoveReasonRequired,
    ),
  )
  @ApiNotFoundResponse(ReceiptNotFoundResponse)
  @ApiConflictResponse(
    receiptDecisionConflictResponse(P.receiptAlreadySetAside),
  )
  @ApiServiceUnavailableResponse(SalesDataUnavailableResponse)
  async setAside(
    @Body() body: ReceiptDecisionDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new SetAsideReceiptCommand(
        body.detailCode,
        body.version,
        body.receipt,
        body.givenReason(),
        actingUser.id,
      ),
    );
  }
}
