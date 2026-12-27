import {
  PROFORMA_LINE_KINDS,
  type ProformaLineKind,
} from '@finance/domain/value/proforma-line';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

/**
 * A pro-forma line as Nosa holds it. Its amount is
 * `quantity × unitPrice − discount + tax + fare`; of an adjustment only
 * `title` and the money are read, `unitPrice` as the line's price.
 */
export class SeedProformaLineDto {
  @IsString()
  @IsNotEmpty()
  proformaNumber: string;

  /** `goods` when absent. */
  @IsOptional()
  @IsEnum(PROFORMA_LINE_KINDS)
  kind?: ProformaLineKind;

  @IsOptional()
  @IsString()
  title?: string;

  @IsString()
  goodsCode: string;

  @IsString()
  goodsName: string;

  /** A decimal, unscaled. */
  @IsString()
  quantity: string;

  @IsString()
  unit: string;

  /** In Rial, a whole number; so are the three below. */
  @IsInt()
  unitPrice: number;

  @IsInt()
  discount: number;

  @IsInt()
  tax: number;

  @IsInt()
  fare: number;
}

export class SeedProformaLinesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeedProformaLineDto)
  lines: SeedProformaLineDto[];
}

export class SetProformaLinesAvailabilityDto {
  @IsBoolean()
  available: boolean;
}
