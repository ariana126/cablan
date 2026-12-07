import { BomEditSource } from '@boms/domain/value/bom-edit-source';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

// Issue #136: an edit's material line may send `weight: null`, for a line
// stored unmeasured (one the System Admin's correction of the product added).
// Whether it may stay so is the daily BOM's rule — any other `null` is a 400
// `material-weight-required` from the domain. A missing, zero, negative or
// non-numeric weight is still the ordinary 400 here.
export class UpdateBomMaterialDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440002' })
  materialId: string;

  @ValidateIf((dto: UpdateBomMaterialDto) => dto.weight !== null)
  @IsNumber()
  @IsPositive()
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 150,
    description:
      'Weight of one metre in grams, edited directly (never a sample weight); `null` only for a line stored unmeasured, which then stays so (any other `null` is a 400 `material-weight-required`).',
  })
  weight: number | null;
}

export class UpdateBomComponentDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  componentId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateBomMaterialDto)
  @ApiProperty({ type: UpdateBomMaterialDto, isArray: true })
  materials: UpdateBomMaterialDto[];
}

// A partial edit, mirroring `UpdateStandardBomDto`: every field is optional
// and independently updatable (see `EditBomCommand`), but a field that *is*
// present must still be well-formed.
//
// `orderNumber`/`trackingNumber` deliberately skip `@IsOptional()` in favour
// of `@ValidateIf`, the same substitution `UpdateStandardBomDto.standardLength`
// makes: `@IsOptional()` treats a missing key *and* an explicit `null` as
// "skip validation" alike, which would let a cleared text input's `null`
// slip past `@IsNotEmpty()` untouched — exactly the "پاک کردن شماره
// سفارش/ردیابی" scenarios `registring-bom.feature` rejects as a validation
// error, not a silent no-op edit. `@ValidateIf` only skips validation when
// the key is missing entirely (`undefined`, "leave unchanged"); an explicit
// `null` still runs `@IsString()`/`@IsNotEmpty()` and is rejected as an
// ordinary 400.
//
// `description`, by contrast, may be cleared freely — no `@ValidateIf` guard,
// mirroring how `description` behaves on `UpdateStandardBomDto`.
//
// `components`, when given, replaces the whole composition wholesale (see
// `Bom.edit()`'s doc comment) and reuses `RegisterBomComponentDto`
// verbatim — there is no id-optional "new vs. reused" variant, since this
// module never creates a new `Component`/`Material` master row.
//
// `miCode` is guarded the other way around: it is only validated
// — and so only required — when `components` is also given, mirroring
// `EditBomCommand`'s own "required in practice, not in type" note (see
// src/modules/boms/CLAUDE.md). Supplying `components` without it is an
// ordinary 400 before a command is ever constructed.
//
// `editReason` is only type-checked, never required — like
// `RejectBomDto.reason`: whether a reason is needed depends on whether the
// edit changes anything, which only `Bom.edit()` knows, so a missing, empty or
// whitespace-only reason reaches it and is refused there as the 400
// `edit-reason-required` problem. `editSource` says where the edit was made
// and defaults to the daily BOMs page.
export class UpdateBomDto {
  @ValidateIf((dto: UpdateBomDto) => dto.orderNumber !== undefined)
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({
    example: 'SO-9999',
    description:
      "A changed order number must name a defined order (else 400 `bom-order-not-defined`) holding the daily BOM's MI code (else 400 `bom-mi-code-not-in-order`)",
  })
  orderNumber?: string;

  @ValidateIf((dto: UpdateBomDto) => dto.trackingNumber !== undefined)
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({ example: 'TN-0000' })
  trackingNumber?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'Updated description' })
  description?: string;

  // Issue #143. `@ValidateIf` like the order and tracking numbers: left out
  // keeps the length, but a cleared one (`null`, `''`) is refused.
  @ValidateIf((dto: UpdateBomDto) => dto.sampleLength !== undefined)
  @IsInt()
  @Min(1)
  @ApiPropertyOptional({
    example: 25,
    minimum: 1,
    description:
      "The sample's corrected length («طول نمونه»), in whole centimetres. Without `components` every measured per-metre weight is rescaled in proportion (weight × old length ÷ new length, rounded half-up to 2 decimals); with `components` their weights are taken as the final per-metre weights. A daily BOM registered without a length is given one, nothing rescaled. Read as the first change line, `طول نمونه از {old} به {new} تغییر کرد`.",
  })
  sampleLength?: number;

  @ValidateIf((dto: UpdateBomDto) => dto.components !== undefined)
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({
    example: '0001',
    description:
      "The MI code the composition is cloned from (required with `components`). Another MI code than the daily BOM's changes it (issue #101): it must be one of its order's MI codes, of the same product (else 400 `bom-mi-code-not-in-order`), and needs `components`, cloned from the new MI — the daily BOM's MI, product name and standard length follow it, and it is pinned to the new MI's current standard BOM (none while it has none), and a reviewed daily BOM returns to pending.",
  })
  miCode?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateBomComponentDto)
  @ApiPropertyOptional({
    type: UpdateBomComponentDto,
    isArray: true,
  })
  components?: UpdateBomComponentDto[];

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    example: 'خطای ترازو',
    description:
      'Why the daily BOM is edited («دلیل ویرایش»); stored trimmed, with Persian digits as English ones. Required in substance for an edit that changes something: missing, empty or whitespace-only is then a 400 `edit-reason-required` and nothing is changed. A save that changes nothing needs none.',
  })
  editReason?: string;

  @IsOptional()
  @IsEnum(BomEditSource)
  @ApiPropertyOptional({
    enum: BomEditSource,
    enumName: 'BomEditSource',
    default: BomEditSource.DailyBoms,
    example: BomEditSource.DailyBoms,
    description:
      "Where the edit was made: the daily BOMs page (also the post-registration preview) or the review dashboard. An edit from the dashboard by a Management or System Admin user is a review edit, noted on approval as a block of the management note; every other edit is a correction, kept in the BOM's `editHistory`. Defaults to `dailyBoms`.",
  })
  editSource?: BomEditSource;
}
