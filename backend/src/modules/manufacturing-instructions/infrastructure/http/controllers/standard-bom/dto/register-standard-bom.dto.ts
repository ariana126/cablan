import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

/** One line of its MI, weighed (ADR 0011). */
export class StandardBomWeightDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  componentId: string;

  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440002' })
  materialId: string;

  @IsNumber()
  @IsPositive()
  @ApiProperty({
    example: 150,
    minimum: 0,
    exclusiveMinimum: true,
    description: 'Weight in grams per metre, more than zero',
  })
  weight: number;
}

/**
 * A standard BOM («آنالیز استاندارد») of an MI: a weight for exactly each of
 * the MI's `(component, material)` lines. Its MI code, standard length and
 * product are its MI's.
 */
export class RegisterStandardBomDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  manufacturingInstructionId: string;

  /** «فعال»: the sales flag — required, never "current". */
  @IsDefined()
  @IsBoolean()
  @ApiProperty({
    example: true,
    description:
      '«فعال»: the sales flag. Never whether it is its MI’s current standard BOM («جاری»)',
  })
  active: boolean;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'Standard for network cables' })
  description?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StandardBomWeightDto)
  @ApiProperty({
    type: StandardBomWeightDto,
    isArray: true,
    description:
      "A weight for exactly each of its MI's lines: one missing is a 400 standard-bom-weight-missing, a line not of the MI a 400 standard-bom-line-not-in-mi",
  })
  weights: StandardBomWeightDto[];
}
