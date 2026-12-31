import { GetProductDailyBomsQuery } from '@boms/application/queries/get-product-daily-boms/get-product-daily-boms.query';
import { ProductDailyBom } from '@boms/application/queries/get-product-daily-boms/product-daily-bom.read-model';
import { ListDashboardProductsQuery } from '@boms/application/queries/list-dashboard-products/list-dashboard-products.query';
import { ProductDashboardSummary } from '@boms/application/queries/list-dashboard-products/product-dashboard-summary.read-model';
import { BomDashboardFilters } from '@boms/application/service/bom-dashboard.repository';
import { ApprovalStatus } from '@boms/domain/value/approval-status';
import {
  BomEditRecordSchema,
  EditHistoryProperty,
} from '@boms/infrastructure/http/bom-edit-record.schema';
import { MaterialWeightDifferenceSchema } from '@boms/infrastructure/http/material-weight-difference.schema';
import { Identity, PRODUCTION_OVERSIGHT_ROLES } from '@framework/domain';
import {
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  Roles,
  RolesGuard,
  ValidationErrorSchema,
} from '@framework/infrastructure';
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { DashboardProductsDto } from './dto/dashboard-products.dto';
import { ProductDailyBomsDto } from './dto/product-daily-boms.dto';

// Read-only sidecar of `BomController`: the two endpoints that drive the
// "داشبورد بررسی روزانه آنالیز های روزانه" page. Like the reporting
// endpoints on `BomController` (`POST /boms/report`, `GET /boms/:id`), it is
// open to the "گزارشگیر" (Reporter) persona, which is excluded from every
// write endpoint on `BomController` and is exactly who this dashboard exists
// for — but, unlike them, not to the QC inspector, whose «گزارشات» folder is
// gone (issue #130). See src/modules/boms/CLAUDE.md.
//
// Both endpoints take the same optional filters — the `from`/`to` pair
// (inclusive on both ends) and the report's
// `approvalStatuses`/`reviewers`/`shifts` — where an absent key means
// "unfiltered" and `[]` means "match nothing", and are wired through the
// `QueryBus` to their own application handlers — no direct call into the
// dashboard repository from here.
//
// One intentional non-404: a `:productId` that doesn't resolve to an
// existing product is *not* a 404 from this controller. The application
// handler does not validate the productId (it just passes it through to
// the repository's `listProductDailyBoms`, which returns an empty list
// when no standard BOMs match that productId), and adding a 404 here
// would mean introducing a new domain exception type just to surface
// "this productId had no daily BOMs in range" — a case the dashboard
// already renders correctly as an empty list. The only practical
// "product not found" surface is a query that returns an empty list;
// rather than special-case it, the controller lets that fall through
// as a 200 with `items: []`. This matches how `GET /boms/report` treats
// "no BOMs match these filters" — the same "empty set is a valid
// response, not an error" convention.
const DashboardProductSchema = {
  properties: {
    productId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440010',
    },
    productName: {
      type: 'string',
      example: 'کابل شبکه U/UTP 0.42 LEGRAND',
    },
    // The product's full code (the product tree) — null only before its
    // carry-over.
    productCode: { type: 'string', nullable: true, example: '02/003/4/001/7' },
    dailyBomCount: { type: 'number', example: 4 },
    lastRegisteredAt: {
      type: 'string',
      example: '2026-06-22T04:00:00.000Z',
      description:
        "The newest registration time among the product's daily BOMs in the range",
    },
  },
} as const;

const DashboardProductsResponseSchema = {
  properties: {
    items: { type: 'array', items: DashboardProductSchema },
  },
} as const;

// A plain (mutable) array: Swagger's `enum` rejects the readonly tuple an
// `as const` literal would make of it.
const APPROVAL_STATUS_VALUES: ApprovalStatus[] = Object.values(ApprovalStatus);

const ProductDailyBomSchema = {
  properties: {
    id: { type: 'string', example: '550e8400-e29b-41d4-a716-446655440003' },
    orderNumber: { type: 'string', example: 'ORD-2001' },
    trackingNumber: { type: 'string', example: 'TRK-3001' },
    registeredAt: { type: 'string', example: '2026-06-22T04:00:00.000Z' },
    registeredBy: {
      type: 'string',
      example: 'نیکروش',
      description:
        'The display name of the QC operator who registered the daily BOM',
    },
    description: { type: 'string', example: 'بررسی کیفیت اولیه' },
    miCode: { type: 'string', example: '1001' },
    // The standard BOM it is pinned to (ADR 0011) — null while its MI has
    // none: its score and every line's comparison are null then, and it is
    // listed after the scored ones.
    standardBomId: {
      type: 'string',
      nullable: true,
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
    sampleLength: {
      type: 'integer',
      nullable: true,
      example: 25,
      description:
        'The length of the sample weighed («طول نمونه»), in whole centimetres (issue #143); null for a daily BOM registered before it was asked. The weights are per metre.',
    },
    approvalStatus: {
      type: 'string',
      enum: APPROVAL_STATUS_VALUES,
      example: 'approved',
    },
    reviewedBy: {
      type: 'string',
      nullable: true,
      example: 'مصطفی',
      description:
        'The display name of whoever approved or rejected the daily BOM; null while pending',
    },
    managementNote: {
      type: 'string',
      nullable: true,
      example: 'وزن جز مغزی مواد اولیه مسی از 3 به 2 تغییر کرد',
      description:
        "The review's management note: a rejection's reason, or on approval the review edits (a reviewer's edits from the dashboard) of that review, one block each — its heading line, then its change lines (newline-separated); null while pending and on an approval with no review edits",
    },
    ...EditHistoryProperty,
    score: { type: 'number', nullable: true, example: 3 },
    lines: { type: 'array', items: MaterialWeightDifferenceSchema },
  },
} as const;

const ProductDailyBomsResponseSchema = {
  properties: {
    items: { type: 'array', items: ProductDailyBomSchema },
  },
} as const;

@ApiTags('boms-dashboard')
@ApiBearerAuth()
@ApiExtraModels(BomEditRecordSchema)
@Controller('boms/dashboard')
export class BomDashboardController {
  constructor(private readonly queryBus: QueryBus) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_OVERSIGHT_ROLES)
  @ApiForbiddenResponse({
    description: 'Not a production role, or the QC inspector',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "List every product with at least one daily BOM in the given range matching the approval and shift filters, with each product's count and newest registration over those matching daily BOMs, sorted by product name ascending",
  })
  @ApiOkResponse({ schema: DashboardProductsResponseSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  async listProducts(
    @Body() body: DashboardProductsDto,
  ): Promise<{ items: ProductDashboardSummary[] }> {
    const items: ProductDashboardSummary[] = await this.queryBus.execute(
      new ListDashboardProductsQuery(toDashboardFilters(body)),
    );
    return { items };
  }

  @Post(':productId/daily-boms')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_OVERSIGHT_ROLES)
  @ApiForbiddenResponse({
    description: 'Not a production role, or the QC inspector',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "List every daily BOM for the given product in the given range matching the approval and shift filters, with each BOM's score (sum of |actualWeight - standardWeight| over its material lines) and a breakdown of those lines, sorted by score descending",
  })
  @ApiOkResponse({ schema: ProductDailyBomsResponseSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  async listProductDailyBoms(
    @Param('productId') productId: string,
    @Body() body: ProductDailyBomsDto,
  ): Promise<{ items: ProductDailyBom[] }> {
    const items: ProductDailyBom[] = await this.queryBus.execute(
      new GetProductDailyBomsQuery(
        Identity.fromString(productId),
        toDashboardFilters(body),
      ),
    );
    return { items };
  }
}

// A key the request omitted stays `undefined` (unfiltered), and an empty list
// stays `[]` (match nothing) — the two must never be collapsed here.
function toDashboardFilters(
  body: DashboardProductsDto | ProductDailyBomsDto,
): BomDashboardFilters {
  return {
    from: body.from === undefined ? undefined : new Date(body.from),
    to: body.to === undefined ? undefined : new Date(body.to),
    approvalStatuses: body.approvalStatuses,
    reviewers: body.reviewers,
    shifts: body.shifts,
    orderNumber: body.orderNumber,
    trackingNumber: body.trackingNumber,
  };
}
