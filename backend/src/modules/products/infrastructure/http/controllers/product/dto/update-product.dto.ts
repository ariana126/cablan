import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ProductNamingValue } from '@products/domain/value/product-naming.vo';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDefined,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  Validate,
  ValidateNested,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

import { PRODUCT_NAMINGS } from './register-product.dto';

// Issue #136: `replacesId` names the current line an entry replaces, so it is
// never given together with `id` (the line kept).
@ValidatorConstraint({ name: 'replacesIdWithoutId' })
class ReplacesIdWithoutId implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    return (args.object as { id?: string }).id === undefined;
  }

  defaultMessage(): string {
    return 'replacesId is never given together with id';
  }
}

// Issue #136: standard weights belong to an added material only — a kept or
// replacing line keeps the weights its standard BOMs already hold.
@ValidatorConstraint({ name: 'standardWeightsOnAddedMaterial' })
class StandardWeightsOnAddedMaterial implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const entry = args.object as { id?: string; replacesId?: string };
    return entry.id === undefined && entry.replacesId === undefined;
  }

  defaultMessage(): string {
    return 'standardWeights is given only for an added material, with neither id nor replacesId';
  }
}

// Issue #136: one standard weight per standard BOM — a second for the same
// one would leave which of them counts to chance.
@ValidatorConstraint({ name: 'oneStandardWeightPerStandardBom' })
class OneStandardWeightPerStandardBom implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (!Array.isArray(value)) {
      return true;
    }
    const ids = value.map(
      (entry: { standardBomId?: unknown }) => entry?.standardBomId,
    );
    return new Set(ids).size === ids.length;
  }

  defaultMessage(): string {
    return 'standardWeights names each standard BOM at most once';
  }
}

/** One standard weight of an added material, for one standard BOM of the product (issue #136). */
export class ProductMaterialStandardWeightDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440010' })
  standardBomId: string;

  @IsNumber()
  @IsPositive()
  // Explicit bounds: the Swagger plugin renders `@IsPositive()` as
  // `minimum: 1`, which would wrongly refuse a weight under one gram.
  @ApiProperty({
    example: 20,
    minimum: 0,
    exclusiveMinimum: true,
    description: 'Standard weight in grams, more than zero',
  })
  weight: number;
}

// A composition entry that carries an `id` refers to a component/material
// already part of this product's *current* composition and is kept as-is;
// one with no `id` is registered brand new — exactly like
// `RegisterProductComponentDto`/`RegisterProductMaterialDto`, which stay
// id-less since registration never has an existing composition to reconcile
// against. See `ProductCompositionFactory.reconcileComponentLines` and
// src/modules/products/CLAUDE.md.
export class EditProductMaterialDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({ example: '550e8400-e29b-41d4-a716-446655440002' })
  id?: string;

  @IsOptional()
  @IsUUID()
  @Validate(ReplacesIdWithoutId)
  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440003',
    description:
      'Issue #136: the id of the current material of this component this entry replaces in place, resolved by `name` like a new one. Never with `id`. An unknown id is a 400 `product-composition-entry-not-found`.',
  })
  replacesId?: string;

  @IsOptional()
  @Validate(StandardWeightsOnAddedMaterial)
  @Validate(OneStandardWeightPerStandardBom)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductMaterialStandardWeightDto)
  @ApiPropertyOptional({
    type: ProductMaterialStandardWeightDto,
    isArray: true,
    description:
      "Issue #136: for an added material (neither `id` nor `replacesId`) of a product in use, its standard weight for each of the product's standard BOMs, carried into them by the System Admin's correction. One missing (or naming a standard BOM not of the product) is a 400 `standard-weight-required`.",
  })
  standardWeights?: ProductMaterialStandardWeightDto[];

  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'Steel Rod' })
  name: string;
}

export class EditProductComponentDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({ example: '550e8400-e29b-41d4-a716-446655440001' })
  id?: string;

  @IsOptional()
  @IsUUID()
  @Validate(ReplacesIdWithoutId)
  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440004',
    description:
      "Issue #136: the id of the product's current component this entry replaces in place, resolved by `name` like a new one; its material entries' `id`s refer to the replaced component's materials. Never with `id`. An unknown id is a 400 `product-composition-entry-not-found`.",
  })
  replacesId?: string;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'Bolt' })
  name: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EditProductMaterialDto)
  @ApiProperty({ type: EditProductMaterialDto, isArray: true })
  materials: EditProductMaterialDto[];
}

// A partial edit, mirroring `UpdateUserDto`: `name` and `components` are each
// optional and independently updatable (see `EditProductCommand`), but a
// field that *is* present must still be well-formed — `@IsOptional()` skips
// the other validators only when the property is missing entirely.
export class UpdateProductDto {
  // Issue #141: may be empty — a path-named product without a closing
  // phrase. An empty full name is refused by the domain as the same 400
  // `validation-error` on `name`.
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    example: 'Gadget',
    description:
      "Named by path: its closing phrase after its folders' names, possibly empty (not at the root). Named by hand: its whole full name, never empty",
  })
  name?: string;

  /**
   * How its full name is made (issue #141) — left as it is when absent. A
   * change of it is an edit of its name: refused while it is in use, but for
   * the System Admin's confirmed correction.
   */
  @IsOptional()
  @IsEnum(PRODUCT_NAMINGS)
  @ApiPropertyOptional({
    enum: Object.values(PRODUCT_NAMINGS),
    description:
      "How its full name is made: 'path' — its folders' names and its name, joined by a space; 'manual' — its name, whole. Absent keeps it as it is",
  })
  naming?: ProductNamingValue;

  /** Its own code in the product tree — required, like a material's. */
  // Trimmed before validation, so a whitespace-only code is a 400 on `code`;
  // free text, never "/" — the separator full codes are joined with.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @Matches(/^[^/]*$/, { message: 'code must not contain "/"' })
  @ApiProperty({
    example: '7',
    description:
      'Its own code in the product tree: free text without "/"; leading zeros kept, Persian digits stored as English ones',
  })
  code: string;

  /**
   * The folder of the product tree it goes to: absent leaves it where it
   * is, `null` is the root, another folder is a move.
   */
  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The folder of the product tree it goes to: absent leaves it where it is, null is the root, another folder moves it',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  folderId?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EditProductComponentDto)
  @ApiPropertyOptional({ type: EditProductComponentDto, isArray: true })
  components?: EditProductComponentDto[];

  /**
   * Issue #110: the System Admin's confirmation, after a 409
   * `record-has-dependents`, to correct its name anyway and carry the
   * correction into every related record and snapshot. Issue #136: also its
   * composition — additions and replacements, never a removal. Ignored for
   * anyone else, and refused (the same 409) when the edit changes anything
   * else.
   */
  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({
    description:
      'System Admin only: apply the correction of its name, code or folder, and of its composition (components or materials added or replaced, never removed), to every related record and history. Ignored for other roles.',
    example: true,
  })
  applyToRelatedRecords?: boolean;
}
