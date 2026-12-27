import { ConvertInvoiceCommand } from '@finance/application/commands/convert-invoice/convert-invoice.command';
import { LinkProformaCommand } from '@finance/application/commands/link-proforma/link-proforma.command';
import { MoveProformaCommand } from '@finance/application/commands/move-proforma/move-proforma.command';
import { RemoveProformaLinkCommand } from '@finance/application/commands/remove-proforma-link/remove-proforma-link.command';
import { SaveDeliveriesCommand } from '@finance/application/commands/save-deliveries/save-deliveries.command';
import { SaveSettlementTermsCommand } from '@finance/application/commands/save-settlement-terms/save-settlement-terms.command';
import { UndoConversionCommand } from '@finance/application/commands/undo-conversion/undo-conversion.command';
import { GetConversionProposalQuery } from '@finance/application/queries/get-conversion-proposal/get-conversion-proposal.query';
import { GetProformaQuery } from '@finance/application/queries/get-proforma/get-proforma.query';
import { GetProformaLinesQuery } from '@finance/application/queries/get-proforma-lines/get-proforma-lines.query';
import { ListLinkCandidatesQuery } from '@finance/application/queries/list-link-candidates/list-link-candidates.query';
import { ListProformasQuery } from '@finance/application/queries/list-proformas/list-proformas.query';
import {
  ConversionProposalReading,
  ProformaDetail,
  ProformaLinesReading,
  ProformaListItem,
} from '@finance/application/queries/proforma.read-model';
import { LinkCandidate } from '@finance/application/queries/proforma-link.read-model';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ProformaMoveName } from '@finance/domain/value/proforma-status-name';
import { FINANCE_PROBLEMS } from '@finance/infrastructure/http/finance-problems';
import {
  conversionConflictResponse,
  ConversionNotFoundResponse,
  LinkConflictResponse,
  LinkNotFoundResponse,
  moveConflictResponse,
  ProformaChangedResponse,
  ProformaLinkNotFoundResponse,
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
import { EndProformaDto } from './dto/end-proforma.dto';
import { expectedEndingOf } from './dto/expected-ending.dto';
import {
  LinkProformaDto,
  RemoveProformaLinkDto,
} from './dto/link-proforma.dto';
import { MoveProformaWithReasonDto } from './dto/move-proforma-with-reason.dto';
import {
  ConversionProposalView,
  ProformaDetailView,
  ProformaListView,
  ProformaView,
} from './dto/proforma.view';
import { ProformaLinesView } from './dto/proforma-line.view';
import {
  LinkCandidatesView,
  LinkCandidateView,
} from './dto/proforma-link.view';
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
 * obligations, and (area 7b) its links to the pro-formas it replaces or adds
 * to. Every write answers 204; the client then reads the pro-forma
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

  @Get(':reference/lines')
  @ApiOperation({
    summary:
      'One pro-forma’s line items and their total, in the sales data’s order',
  })
  @ApiOkResponse({ type: ProformaLinesView })
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  async lines(
    @Param('reference') reference: string,
  ): Promise<ProformaLinesView> {
    const reading = await this.queryBus.execute<
      GetProformaLinesQuery,
      ProformaLinesReading
    >(new GetProformaLinesQuery(reference));
    return this.logged(() => ProformaLinesView.of(reading, reference));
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
  @ApiConflictResponse(moveConflictResponse('approve'))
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
  @ApiConflictResponse(moveConflictResponse('step-back'))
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
    badRequestResponse(
      FINANCE_PROBLEMS.proformaSettledFromAnotherAccount,
      FINANCE_PROBLEMS.proformaMoveReasonRequired,
    ),
  )
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  @ApiConflictResponse(moveConflictResponse('void'))
  async voiding(
    @Param('reference') reference: string,
    @Body() body: EndProformaDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.moveWithReason(
      reference,
      'void',
      body,
      actingUser,
      expectedEndingOf(body),
    );
  }

  @Post(':reference/closure')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Close an approved pro-forma, with a reason' })
  @ApiNoContentResponse({ description: 'Closed' })
  @ApiBadRequestResponse(
    badRequestResponse(
      FINANCE_PROBLEMS.proformaSettledFromAnotherAccount,
      FINANCE_PROBLEMS.proformaMoveReasonRequired,
    ),
  )
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  @ApiConflictResponse(moveConflictResponse('close'))
  async closure(
    @Param('reference') reference: string,
    @Body() body: EndProformaDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.moveWithReason(
      reference,
      'close',
      body,
      actingUser,
      expectedEndingOf(body),
    );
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
  @ApiConflictResponse(moveConflictResponse('reopen'))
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

  @Get(':reference/link-candidates')
  @ApiOperation({
    summary:
      'The pro-formas of the same customer this new one may replace or add to (area 7b), newest first, with what either would do or why it is refused; changes nothing',
  })
  @ApiOkResponse({ type: LinkCandidatesView })
  @ApiNotFoundResponse(ProformaNotFoundResponse)
  async linkCandidates(
    @Param('reference') reference: string,
  ): Promise<LinkCandidatesView> {
    const candidates = await this.queryBus.execute<
      ListLinkCandidatesQuery,
      LinkCandidate[]
    >(new ListLinkCandidatesQuery(reference));
    return {
      items: this.logged(() =>
        candidates.map((candidate) => LinkCandidateView.of(candidate)),
      ),
    };
  }

  @Post(':reference/link')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Link this new pro-forma to the old one it replaces — voided, or closed when an invoice of it is converted, its money freed — or adds to',
  })
  @ApiNoContentResponse({ description: 'Linked' })
  @ApiBadRequestResponse(
    badRequestResponse(
      FINANCE_PROBLEMS.proformaMoveReasonRequired,
      FINANCE_PROBLEMS.proformaSettledFromAnotherAccount,
    ),
  )
  @ApiNotFoundResponse(LinkNotFoundResponse)
  @ApiConflictResponse(LinkConflictResponse)
  async link(
    @Param('reference') reference: string,
    @Body() body: LinkProformaDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new LinkProformaCommand(
        reference,
        body.kind,
        body.targetReference,
        body.expectedVersion,
        body.expectedTargetStatus,
        body.reason ?? null,
        actingUser.id,
        expectedEndingOf(body),
      ),
    );
  }

  @Post(':reference/link-removal')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Remove this new pro-forma’s link, with a reason; the old one stays as it is and may then be reopened. Works when Nosa no longer holds either',
  })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiBadRequestResponse(
    badRequestResponse(FINANCE_PROBLEMS.proformaMoveReasonRequired),
  )
  @ApiNotFoundResponse(ProformaLinkNotFoundResponse)
  @ApiConflictResponse(ProformaChangedResponse)
  async removeLink(
    @Param('reference') reference: string,
    @Body() body: RemoveProformaLinkDto,
    @CurrentUser() actingUser: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new RemoveProformaLinkCommand(
        reference,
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
    expectedEnding?: MoveProformaCommand['expectedEnding'],
  ): Promise<void> {
    await this.commandBus.execute(
      new MoveProformaCommand(
        reference,
        move,
        body.expectedStatus,
        body.reason ?? null,
        null,
        actingUser.id,
        expectedEnding,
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
