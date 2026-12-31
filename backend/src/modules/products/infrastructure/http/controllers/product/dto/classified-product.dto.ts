import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  PRODUCT_NAMINGS,
  type ProductNaming,
} from '@products/domain/value/product-naming.vo';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsString,
  IsUUID,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { whenSent } from '../../classification.validation';

/** The value the product has for one attribute of its family. */
export class ChosenValueDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  attributeId: string;

  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440002' })
  valueId: string;
}

/** A product by its family and values — what registering and classifying one both take. */
export abstract class ClassifiedProductDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  familyId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChosenValueDto)
  @ApiProperty({
    type: ChosenValueDto,
    isArray: true,
    description: 'One for every attribute of the family',
  })
  values: ChosenValueDto[];

  @ValidateIf(whenSent)
  @IsEnum(PRODUCT_NAMINGS)
  @ApiPropertyOptional({
    enum: PRODUCT_NAMINGS,
    default: 'automatic',
    description:
      "How its full name is made: 'automatic' — its family's name and its values; 'manual' — `name`, whole",
  })
  naming?: ProductNaming;

  // Empty or missing when needed, or sent when not, is refused by the domain
  // as the same 400 `validation-error` on `name`.
  @ValidateIf(whenSent)
  @IsString()
  @ApiPropertyOptional({
    example: 'کابل شبکه ویژه',
    description: 'The full name of a manually named product, and only of one',
  })
  name?: string;
}
