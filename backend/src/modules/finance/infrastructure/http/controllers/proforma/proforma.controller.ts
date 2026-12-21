import { ConvertInvoiceCommand } from '@finance/application/commands/convert-invoice/convert-invoice.command';
import { MoveProformaCommand } from '@finance/application/commands/move-proforma/move-proforma.command';
import { SaveDeliveriesCommand } from '@finance/application/commands/save-deliveries/save-deliveries.command';
import { SaveSettlementTermsCommand } from '@finance/application/commands/save-settlement-terms/save-settlement-terms.command';
import { UndoConversionCommand } from '@finance/application/commands/undo-conversion/undo-conversion.command';
import { GetConversionProposalQuery } from '@finance/application/queries/get-conversion-proposal/get-conversion-proposal.query';
import { GetProformaQuery } from '@finance/application/queries/get-proforma/get-proforma.query';
import { ListProformasQuery } from '@finance/application/queries/list-proformas/list-proformas.query';
import {
  ConversionProposalReading,
  ProformaDetail,
  ProformaListItem,
} from '@finance/application/queries/proforma.read-model';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ProformaMoveName } from '@finance/domain/value/proforma-status-name';
import { FINANCE_PROBLEMS } from '@finance/infrastructure/http/finance-problems';
import {
  conversionConflictResponse,
  ConversionNotFoundResponse,
  moveConflictResponse,
  ProformaNotFoundResponse,
  SalesDataUnavailableResponse,
  settlementConflictResponse,
  undoConflictResponse,
  UndoNotFoundResponse,
} from '@finance/infrastructure/http/finance-schemas';
import { FINANCE_ROLES } from '@framework/domain';
import {
  AuthenticatedUser,
  CurrentUser,
  domainErrorSchema,
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  Roles,
  RolesGuard,
  ValidationErrorSchema,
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

import { ApproveProformaDto } from './dto/approve-proforma.dto';
import {
  ConvertInvoiceDto,
  UndoConversionDto,
} from './dto/convert-invoice.dto';
import { MoveProformaWithReasonDto } from './dto/move-proforma-with-reason.dto';
import {
  ConversionProposalView,
  ProformaDetailView,
  ProformaListView,
  ProformaView,
} from './dto/proforma.view';
import { SaveDeliveriesDto } from './dto/save-deliveries.dto';
import { SaveSettlementTermsDto } from './dto/save-settlement-terms.dto';

function badRequestResponse(
  ...problems: (typeof FINANCE_PROBLEMS)[keyof typeof FINANCE_PROBLEMS][]
) {
  return {
    description:
      'A malformed body (validation-error), or a refused reason, approval date, term or delivery',
    schema: {
      oneOf: [
        ValidationErrorSchema,
        ...problems.map((problem) =>
          domainErrorSchema(
            problem.type,
            problem.title,
            problem.status,
            problem.detail,
          ),
        ),
      ],
    },
  };
}

/**
 * «پیش‌فاکتورها»: the sales pro-formas, read live from Nosa (ADR 0012), and
 * their commercial status (area 1), settlement terms and delivery schedule
 * (area 2), and (area 3) the conversion of its invoices into firm
 * obligations. Every write answers 204; the client then reads the pro-forma
 * again.
 */
@ApiTags('Finance')
@ApiBearerAuth()
@Controller('finance/proformas')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...FINANCE_ROLES)
@ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
@ApiForbiddenResponse({
  description: 'The signed-in user’s role may not do this',
})
@ApiServiceUnavailableResponse(SalesDataUnavailableResponse)
export class ProformaController {
  private readonly logger = new Logger(ProformaController.name);

  constructor(
    private readonly queryBus: QueryBus,
    private readonly commandBus: CommandBus,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'The series-20 pro-formas from the finance start date on, newest first, every status',
  })
  @ApiOkResponse({ type: ProformaListView })
  async list(): Promise<ProformaListView> {
    const items = await this.queryBus.execute<
      ListProformasQuery,
      ProformaListItem[]
    >(new ListProformasQuery());
    return {
      items: this.logged(() => items.map((item) => ProformaView.of(item))),
    };
  }

  @Get(':reference')
  @ApiOperation({
    summary:
      'One pro-forma: its facts, status, flags, the moves allowed now and its history (newest first)',
  })
  @ApiOkResponse({ type: ProformaDetailView })
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  async detail(
    @Param('reference') reference: string,
  ): Promise<ProformaDetailView> {
    const detail = await this.queryBus.execute<
      GetProformaQuery,
      ProformaDetail
    >(new GetProformaQuery(reference));
    return this.logged(() => ProformaDetailView.of(detail));
  }

  @Post(':reference/approval')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Approve an awaiting pro-forma, on the date given or today',
  })
  @ApiNoContentResponse({ description: 'Approved' })
  @ApiBadRequestResponse(
    badRequestResponse(
      FINANCE_PROBLEMS.approvalDateInFuture,
      FINANCE_PROBLEMS.approvalDateBeforeProforma,
    ),
  )
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  @ApiConflictResponse(moveConflictResponse(true))
  async approve(
    @Param('reference') reference: string,
    @Body() body: ApproveProformaDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new MoveProformaCommand(
        reference,
        'approve',
        body.expectedStatus,
        null,
        body.approvalDate === undefined
          ? null
          : CalendarDate.fromString(body.approvalDate),
        actingUser.id,
      ),
    );
  }

  @Post(':reference/step-back')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Step an approved pro-forma back to awaiting, with a reason',
  })
  @ApiNoContentResponse({ description: 'Stepped back' })
  @ApiBadRequestResponse(
    badRequestResponse(FINANCE_PROBLEMS.proformaMoveReasonRequired),
  )
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  @ApiConflictResponse(moveConflictResponse(false))
  async stepBack(
    @Param('reference') reference: string,
    @Body() body: MoveProformaWithReasonDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.moveWithReason(reference, 'step-back', body, actingUser);
  }

  @Post(':reference/voiding')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Void an awaiting or approved pro-forma, with a reason',
  })
  @ApiNoContentResponse({ description: 'Voided' })
  @ApiBadRequestResponse(
    badRequestResponse(FINANCE_PROBLEMS.proformaMoveReasonRequired),
  )
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  @ApiConflictResponse(moveConflictResponse(false))
  async voiding(
    @Param('reference') reference: string,
    @Body() body: MoveProformaWithReasonDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.moveWithReason(reference, 'void', body, actingUser);
  }

  @Post(':reference/closure')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Close an approved pro-forma, with a reason' })
  @ApiNoContentResponse({ description: 'Closed' })
  @ApiBadRequestResponse(
    badRequestResponse(FINANCE_PROBLEMS.proformaMoveReasonRequired),
  )
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  @ApiConflictResponse(moveConflictResponse(false))
  async closure(
    @Param('reference') reference: string,
    @Body() body: MoveProformaWithReasonDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.moveWithReason(reference, 'close', body, actingUser);
  }

  @Post(':reference/reopening')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Reopen a void or closed pro-forma to the status it had before, with a reason',
  })
  @ApiNoContentResponse({ description: 'Reopened' })
  @ApiBadRequestResponse(
    badRequestResponse(FINANCE_PROBLEMS.proformaMoveReasonRequired),
  )
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  @ApiConflictResponse(moveConflictResponse(false))
  async reopening(
    @Param('reference') reference: string,
    @Body() body: MoveProformaWithReasonDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.moveWithReason(reference, 'reopen', body, actingUser);
  }

  @Put(':reference/settlement-terms')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Save an awaiting or approved pro-forma’s settlement terms, the whole list; once approved, with a reason, its obligations taken out and derived again',
  })
  @ApiNoContentResponse({ description: 'Saved' })
  @ApiBadRequestResponse(
    badRequestResponse(
      FINANCE_PROBLEMS.proformaMoveReasonRequired,
      FINANCE_PROBLEMS.settlementTermsMultipleRemainders,
      FINANCE_PROBLEMS.settlementPrepaymentDueBasis,
      FINANCE_PROBLEMS.settlementDueDateBeforeProforma,
      FINANCE_PROBLEMS.settlementDeliveryNotFound,
      FINANCE_PROBLEMS.settlementTermsExceedFinalAmount,
      FINANCE_PROBLEMS.settlementRemainderZero,
    ),
  )
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  @ApiConflictResponse(settlementConflictResponse(false))
  async saveSettlementTerms(
    @Param('reference') reference: string,
    @Body() body: SaveSettlementTermsDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new SaveSettlementTermsCommand(
        reference,
        body.expectedVersion,
        body.reason ?? null,
        body.terms.map((term) => term.toTerm()),
        actingUser.id,
      ),
    );
  }

  @Put(':reference/deliveries')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Save an awaiting or approved pro-forma’s delivery schedule, the whole schedule; once approved, with a reason, obligations following a re-dated delivery re-dated',
  })
  @ApiNoContentResponse({ description: 'Saved' })
  @ApiBadRequestResponse(
    badRequestResponse(
      FINANCE_PROBLEMS.proformaMoveReasonRequired,
      FINANCE_PROBLEMS.deliveryDateBeforeProforma,
    ),
  )
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  @ApiConflictResponse(settlementConflictResponse(true))
  async saveDeliveries(
    @Param('reference') reference: string,
    @Body() body: SaveDeliveriesDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new SaveDeliveriesCommand(
        reference,
        body.expectedVersion,
        body.reason ?? null,
        body.deliveries.map((delivery) => delivery.toDelivery()),
        actingUser.id,
      ),
    );
  }

  @Get(':reference/invoices/:invoiceReference/conversion-proposal')
  @ApiOperation({
    summary:
      'The proposal for converting one invoice of the pro-forma into firm obligations (design §5.2); changes nothing',
  })
  @ApiOkResponse({ type: ConversionProposalView })
  @ApiNotFoundResponse(ConversionNotFoundResponse)
  @ApiConflictResponse(conversionConflictResponse(false))
  async conversionProposal(
    @Param('reference') reference: string,
    @Param('invoiceReference') invoiceReference: string,
  ): Promise<ConversionProposalView> {
    const reading = await this.queryBus.execute<
      GetConversionProposalQuery,
      ConversionProposalReading
    >(new GetConversionProposalQuery(reference, invoiceReference));
    return this.logged(() =>
      ConversionProposalView.of(reading, reading.invoice.proformaReference),
    );
  }

  @Post(':reference/invoices/:invoiceReference/conversion')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Convert one invoice of an approved pro-forma into firm obligations, its forecasts shrunk; a reason when a row differs from the proposal',
  })
  @ApiNoContentResponse({ description: 'Converted' })
  @ApiBadRequestResponse(
    badRequestResponse(
      FINANCE_PROBLEMS.conversionFirmAmountZero,
      FINANCE_PROBLEMS.settlementDueDateBeforeProforma,
      FINANCE_PROBLEMS.conversionFirmTotalMismatch,
      FINANCE_PROBLEMS.conversionForecastBelowZero,
      FINANCE_PROBLEMS.conversionShrinkTotalMismatch,
      FINANCE_PROBLEMS.proformaMoveReasonRequired,
    ),
  )
  @ApiNotFoundResponse(ConversionNotFoundResponse)
  @ApiConflictResponse(conversionConflictResponse(true))
  async convertInvoice(
    @Param('reference') reference: string,
    @Param('invoiceReference') invoiceReference: string,
    @Body() body: ConvertInvoiceDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new ConvertInvoiceCommand(
        reference,
        invoiceReference,
        body.expectedVersion,
        BigInt(body.expectedInvoiceAmount),
        body.reason ?? null,
        body.toRequest(),
        actingUser.id,
      ),
    );
  }

  @Post(':reference/invoices/:invoiceReference/conversion-undo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Undo an invoice’s active conversion on an approved pro-forma, with a reason; Nosa’s link is not required',
  })
  @ApiNoContentResponse({ description: 'Undone' })
  @ApiBadRequestResponse(
    badRequestResponse(FINANCE_PROBLEMS.proformaMoveReasonRequired),
  )
  @ApiNotFoundResponse(UndoNotFoundResponse)
  @ApiConflictResponse(undoConflictResponse)
  async undoConversion(
    @Param('reference') reference: string,
    @Param('invoiceReference') invoiceReference: string,
    @Body() body: UndoConversionDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new UndoConversionCommand(
        reference,
        invoiceReference,
        body.expectedVersion,
        body.reason ?? null,
        actingUser.id,
      ),
    );
  }

  private async moveWithReason(
    reference: string,
    move: Exclude<ProformaMoveName, 'approve'>,
    body: MoveProformaWithReasonDto,
    actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new MoveProformaCommand(
        reference,
        move,
        body.expectedStatus,
        body.reason ?? null,
        null,
        actingUser.id,
      ),
    );
  }

  /**
   * The exception filter answers an unmapped error with a bare 500 and logs
   * nothing, so a view that cannot be built (an amount JSON cannot carry
   * exactly) is logged here.
   */
  private logged<T>(build: () => T): T {
    try {
      return build();
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
}
