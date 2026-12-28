import { AllocateReceiptCommand } from '@finance/application/commands/allocate-receipt/allocate-receipt.command';
import { AwaitChequeCommand } from '@finance/application/commands/await-cheque/await-cheque.command';
import { DecideReturnCommand } from '@finance/application/commands/decide-return/decide-return.command';
import { MoveToCreditCommand } from '@finance/application/commands/move-to-credit/move-to-credit.command';
import { RecordOpeningObligationsCommand } from '@finance/application/commands/record-opening-obligations/record-opening-obligations.command';
import { ReturnChequeCommand } from '@finance/application/commands/return-cheque/return-cheque.command';
import { SetOpeningCreditCommand } from '@finance/application/commands/set-opening-credit/set-opening-credit.command';
import { SpendCreditCommand } from '@finance/application/commands/spend-credit/spend-credit.command';
import { UndoOpeningObligationCommand } from '@finance/application/commands/undo-opening-obligation/undo-opening-obligation.command';
import { UndoReturnCommand } from '@finance/application/commands/undo-return/undo-return.command';
import { UndoSettlementCommand } from '@finance/application/commands/undo-settlement/undo-settlement.command';
import {
  CustomerAccountDetail,
  CustomerAccountListItem,
} from '@finance/application/queries/customer-account.read-model';
import { GetCustomerAccountQuery } from '@finance/application/queries/get-customer-account/get-customer-account.query';
import { ListCustomerAccountsQuery } from '@finance/application/queries/list-customer-accounts/list-customer-accounts.query';
import { UndoableSettlementKind } from '@finance/domain/value/account-settlement';
import { FINANCE_PROBLEMS } from '@finance/infrastructure/http/finance-problems';
import {
  accountNotFoundResponse,
  accountRefusalResponse,
  CustomerAccountChangedResponse,
  CustomerAccountNotFoundResponse,
  OpeningObligationUndoConflictResponse,
  returnConflictResponse,
  SalesDataUnavailableResponse,
} from '@finance/infrastructure/http/finance-schemas';
import { FINANCE_ROLES, Role } from '@framework/domain';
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

import {
  CustomerAccountListItemView,
  CustomerAccountListView,
  CustomerAccountView,
} from './dto/customer-account.view';
import { CustomerAccountQueryDto } from './dto/customer-account-query.dto';
import {
  AllocateReceiptDto,
  DecideReturnDto,
  MoveToCreditDto,
  ReceiptReasonDto,
  RecordOpeningObligationsDto,
  SetOpeningCreditDto,
  SpendCreditDto,
  UndoAllocationDto,
  UndoCreditMoveDto,
  UndoCreditSpendDto,
  UndoOpeningObligationDto,
  UndoReturnDecisionDto,
} from './dto/customer-account-writes.dto';

const P = FINANCE_PROBLEMS;

/** A row's refusals (R), in the contract's order: 404s, then 400s. */
const ROW_NOT_FOUND = [
  P.proformaNotFound,
  P.salesInvoiceNotFound,
  P.obligationNotFound,
  P.invoiceObligationNotFound,
  P.openingObligationNotFound,
] as const;
const ROW_REFUSED = [
  P.obligationOfAnotherCustomer,
  P.obligationNotFirm,
  P.proformaSettledFromAnotherAccount,
  P.invoiceSettledFromAnotherAccount,
] as const;
const SETTLEMENT_NOT_FOUND = [P.settlementNotFound] as const;
const REASON_AND_UNDONE = [
  P.settlementAlreadyUndone,
  P.proformaMoveReasonRequired,
] as const;

/**
 * «حساب‌های مشتریان» (finance area 4): each customer's account — its
 * receipts read live from Nosa, their allocation to the firm obligations of
 * its pro-formas and invoices, its credit, and (area 5) the decisions on its bounced cheques, and (area 7) on its sales
 * returns. A customer is its
 * detail code, sent in the query or the body (it holds a «/»). Every write
 * carries the account's `expectedVersion` and answers 204; the client then
 * reads the account again.
 */
@ApiTags('Finance')
@ApiBearerAuth()
@Controller('finance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...FINANCE_ROLES)
@ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
@ApiForbiddenResponse({
  description: 'The signed-in user’s role may not do this',
})
@ApiServiceUnavailableResponse(SalesDataUnavailableResponse)
export class CustomerAccountController {
  private readonly logger = new Logger(CustomerAccountController.name);

  constructor(
    private readonly queryBus: QueryBus,
    private readonly commandBus: CommandBus,
  ) {}

  @Get('customer-accounts')
  @ApiOperation({
    summary:
      'Every customer of a pro-forma, a receipt allocated to sales, a sales return or an invoice with terms from the start date on, or whose account holds anything but the treasurer’s decisions — by detail code, with its totals and flags',
  })
  @ApiOkResponse({ type: CustomerAccountListView })
  async list(): Promise<CustomerAccountListView> {
    const items = await this.queryBus.execute<
      ListCustomerAccountsQuery,
      CustomerAccountListItem[]
    >(new ListCustomerAccountsQuery());
    return {
      items: this.logged(() =>
        items.map((item) => CustomerAccountListItemView.of(item)),
      ),
    };
  }

  @Get('customer-account')
  @ApiOperation({
    summary:
      'One customer’s account: its totals, receipts allocated to sales, firm obligations, active settlements, sales returns and history',
  })
  @ApiOkResponse({ type: CustomerAccountView })
  @ApiNotFoundResponse(CustomerAccountNotFoundResponse)
  async detail(
    @Query() query: CustomerAccountQueryDto,
  ): Promise<CustomerAccountView> {
    const detail = await this.queryBus.execute<
      GetCustomerAccountQuery,
      CustomerAccountDetail
    >(new GetCustomerAccountQuery(query.detailCode));
    return this.logged(() => CustomerAccountView.ofDetail(detail));
  }

  @Post('customer-account/allocations')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Allocate a receipt to firm obligations of the customer',
  })
  @ApiNoContentResponse({ description: 'Allocated' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      P.receiptNotToSales,
      P.chequeBounced,
      ...ROW_REFUSED,
      P.settlementAmountZero,
      P.receiptAmountExceeded,
      P.obligationAmountExceeded,
    ),
  )
  @ApiNotFoundResponse(
    accountNotFoundResponse(P.receiptNotFound, ...ROW_NOT_FOUND),
  )
  @ApiConflictResponse(CustomerAccountChangedResponse)
  async allocate(
    @Body() body: AllocateReceiptDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new AllocateReceiptCommand(
        body.detailCode,
        body.expectedVersion,
        body.receiptReference,
        body.settlementRows(),
        actingUser.id,
      ),
    );
  }

  @Post('customer-account/credit-moves')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Move part of a receipt to the customer’s credit',
  })
  @ApiNoContentResponse({ description: 'Moved to credit' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      P.receiptNotToSales,
      P.chequeBounced,
      P.settlementAmountZero,
      P.receiptAmountExceeded,
    ),
  )
  @ApiNotFoundResponse(accountNotFoundResponse(P.receiptNotFound))
  @ApiConflictResponse(CustomerAccountChangedResponse)
  async moveToCredit(
    @Body() body: MoveToCreditDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new MoveToCreditCommand(
        body.detailCode,
        body.expectedVersion,
        body.receiptReference,
        BigInt(body.amount),
        actingUser.id,
      ),
    );
  }

  @Post('customer-account/credit-spends')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Spend the customer’s credit on its firm obligations',
  })
  @ApiNoContentResponse({ description: 'Spent' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      ...ROW_REFUSED,
      P.settlementAmountZero,
      P.creditBalanceExceeded,
      P.obligationAmountExceeded,
    ),
  )
  @ApiNotFoundResponse(accountNotFoundResponse(...ROW_NOT_FOUND))
  @ApiConflictResponse(CustomerAccountChangedResponse)
  async spendCredit(
    @Body() body: SpendCreditDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new SpendCreditCommand(
        body.detailCode,
        body.expectedVersion,
        body.settlementRows(),
        actingUser.id,
      ),
    );
  }

  @Post('customer-account/allocation-undo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Undo an allocation, with a reason' })
  @ApiNoContentResponse({ description: 'Undone' })
  @ApiBadRequestResponse(accountRefusalResponse(...REASON_AND_UNDONE))
  @ApiNotFoundResponse(accountNotFoundResponse(...SETTLEMENT_NOT_FOUND))
  @ApiConflictResponse(CustomerAccountChangedResponse)
  async undoAllocation(
    @Body() body: UndoAllocationDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.undo(body, 'allocation', body.allocationId, actingUser);
  }

  @Post('customer-account/credit-spend-undo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Undo a credit spend, with a reason' })
  @ApiNoContentResponse({ description: 'Undone' })
  @ApiBadRequestResponse(accountRefusalResponse(...REASON_AND_UNDONE))
  @ApiNotFoundResponse(accountNotFoundResponse(...SETTLEMENT_NOT_FOUND))
  @ApiConflictResponse(CustomerAccountChangedResponse)
  async undoCreditSpend(
    @Body() body: UndoCreditSpendDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.undo(body, 'credit-spend', body.creditSpendId, actingUser);
  }

  @Post('customer-account/credit-move-undo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Move credit back to its receipt, with a reason — while the balance still holds it',
  })
  @ApiNoContentResponse({ description: 'Undone' })
  @ApiBadRequestResponse(
    accountRefusalResponse(...REASON_AND_UNDONE, P.creditAlreadySpent),
  )
  @ApiNotFoundResponse(accountNotFoundResponse(...SETTLEMENT_NOT_FOUND))
  @ApiConflictResponse(CustomerAccountChangedResponse)
  async undoCreditMove(
    @Body() body: UndoCreditMoveDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.undo(body, 'credit-move', body.creditMoveId, actingUser);
  }

  @Post('customer-account/cheque-returns')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Return a bounced cheque to unpaid, with a reason: every allocation and move to credit of it undone together',
  })
  @ApiNoContentResponse({ description: 'Returned to unpaid' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      P.chequeNotBounced,
      P.bouncedChequeUnused,
      P.proformaMoveReasonRequired,
      P.creditAlreadySpent,
    ),
  )
  @ApiNotFoundResponse(accountNotFoundResponse(P.receiptNotFound))
  @ApiConflictResponse(CustomerAccountChangedResponse)
  async returnCheque(
    @Body() body: ReceiptReasonDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new ReturnChequeCommand(
        body.detailCode,
        body.expectedVersion,
        body.receiptReference,
        body.givenReason(),
        actingUser.id,
      ),
    );
  }

  @Post('customer-account/cheque-waits')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Leave a bounced cheque awaiting collection, with a reason: what it settled is kept',
  })
  @ApiNoContentResponse({ description: 'Awaiting collection' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      P.chequeNotBounced,
      P.bouncedChequeUnused,
      P.chequeAlreadyAwaiting,
      P.proformaMoveReasonRequired,
    ),
  )
  @ApiNotFoundResponse(accountNotFoundResponse(P.receiptNotFound))
  @ApiConflictResponse(CustomerAccountChangedResponse)
  async awaitCheque(
    @Body() body: ReceiptReasonDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new AwaitChequeCommand(
        body.detailCode,
        body.expectedVersion,
        body.receiptReference,
        body.givenReason(),
        actingUser.id,
      ),
    );
  }

  @Post('customer-account/return-decisions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Decide what a sales return does: off its invoice’s unpaid obligations first, the rest to the customer’s credit and, when asked, back into the pro-forma’s forecast',
  })
  @ApiNoContentResponse({ description: 'Decided' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      P.returnBeforeStart,
      P.returnInvoiceNotConverted,
      P.returnInvoiceWithoutTerms,
      P.obligationOfAnotherCustomer,
      P.proformaSettledFromAnotherAccount,
      P.invoiceSettledFromAnotherAccount,
      P.settlementAmountZero,
      P.obligationAmountExceeded,
      P.returnReductionMismatch,
      P.returnForecastAmountInvalid,
      P.returnForecastBeforeReturn,
    ),
  )
  @ApiNotFoundResponse(
    accountNotFoundResponse(
      P.returnNotFound,
      P.obligationNotFound,
      P.invoiceObligationNotFound,
    ),
  )
  @ApiConflictResponse(
    returnConflictResponse(
      P.returnAmountChanged,
      P.returnAlreadyDecided,
      P.returnChequeUndecided,
      P.proformaNotApproved,
      P.proformaChanged,
    ),
  )
  async decideReturn(
    @Body() body: DecideReturnDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new DecideReturnCommand(
        body.detailCode,
        body.expectedVersion,
        body.request(),
        actingUser.id,
      ),
    );
  }

  @Post('customer-account/return-decision-undo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Undo a return’s decision whole, with a reason' })
  @ApiNoContentResponse({ description: 'Undone' })
  @ApiBadRequestResponse(
    accountRefusalResponse(...REASON_AND_UNDONE, P.creditAlreadySpent),
  )
  @ApiNotFoundResponse(accountNotFoundResponse(P.returnDecisionNotFound))
  @ApiConflictResponse(
    returnConflictResponse(P.proformaChanged, P.returnedForecastConverted),
  )
  async undoReturnDecision(
    @Body() body: UndoReturnDecisionDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new UndoReturnCommand(
        body.detailCode,
        body.expectedVersion,
        body.decisionId,
        body.expectedProformaVersion ?? null,
        body.givenReason(),
        actingUser.id,
      ),
    );
  }

  @Post('customer-account/opening-credit')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(Role.SystemAdmin)
  @ApiOperation({
    summary:
      'Set the customer’s opening credit, with a reason (the System Admin only)',
  })
  @ApiNoContentResponse({ description: 'Set' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      P.proformaMoveReasonRequired,
      P.creditBalanceNegative,
    ),
  )
  @ApiNotFoundResponse(CustomerAccountNotFoundResponse)
  @ApiConflictResponse(CustomerAccountChangedResponse)
  async setOpeningCredit(
    @Body() body: SetOpeningCreditDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new SetOpeningCreditCommand(
        body.detailCode,
        body.expectedVersion,
        BigInt(body.amount),
        body.givenReason(),
        actingUser.id,
      ),
    );
  }

  @Post('customer-account/opening-obligations')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(Role.SystemAdmin)
  @ApiOperation({
    summary:
      'Record what the customer owed from before finance’s start, one firm obligation per row, with a reason (the System Admin only)',
  })
  @ApiNoContentResponse({ description: 'Recorded' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      P.proformaMoveReasonRequired,
      P.openingObligationAmountZero,
    ),
  )
  @ApiNotFoundResponse(CustomerAccountNotFoundResponse)
  @ApiConflictResponse(CustomerAccountChangedResponse)
  async recordOpeningObligations(
    @Body() body: RecordOpeningObligationsDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new RecordOpeningObligationsCommand(
        body.detailCode,
        body.expectedVersion,
        body.obligationRows(),
        body.givenReason(),
        actingUser.id,
      ),
    );
  }

  @Post('customer-account/opening-obligation-undo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(Role.SystemAdmin)
  @ApiOperation({
    summary:
      'Undo an opening obligation, with a reason — while nothing settles it (the System Admin only)',
  })
  @ApiNoContentResponse({ description: 'Undone' })
  @ApiBadRequestResponse(
    accountRefusalResponse(
      P.openingObligationAlreadyUndone,
      P.proformaMoveReasonRequired,
    ),
  )
  @ApiNotFoundResponse(accountNotFoundResponse(P.openingObligationNotFound))
  @ApiConflictResponse(OpeningObligationUndoConflictResponse)
  async undoOpeningObligation(
    @Body() body: UndoOpeningObligationDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new UndoOpeningObligationCommand(
        body.detailCode,
        body.expectedVersion,
        body.openingObligationId,
        body.givenReason(),
        actingUser.id,
      ),
    );
  }

  private async undo(
    body: UndoAllocationDto | UndoCreditSpendDto | UndoCreditMoveDto,
    kind: UndoableSettlementKind,
    settlementId: string,
    actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new UndoSettlementCommand(
        body.detailCode,
        body.expectedVersion,
        kind,
        settlementId,
        body.givenReason(),
        actingUser.id,
      ),
    );
  }

  /** A view that cannot be built (an amount beyond a JSON number) is logged here: the exception filter logs nothing for a 500. */
  private logged<T>(build: () => T): T {
    try {
      return build();
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
}
