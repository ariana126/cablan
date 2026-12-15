import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsUUID,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  CONFIRMED_DESCRIPTION,
  whenSent,
} from '../../classification.validation';
import { AllowedValueDto } from './allowed-value.dto';

/** The value one product of the family has for the new attribute. */
export class ProductValueDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440003' })
  productId: string;

  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440002' })
  valueId: string;
}

export class AddProductFamilyAttributeDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  attributeId: string;

  @ValidateIf(whenSent)
  @IsInt()
  @Min(0)
  @ApiPropertyOptional({
    type: Number,
    minimum: 0,
    description: 'Its place in the product tree, from 0. Absent: last',
  })
  position?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllowedValueDto)
  @ApiProperty({
    type: AllowedValueDto,
    isArray: true,
    description: 'The values allowed for it in all branches',
  })
  values: AllowedValueDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductValueDto)
  @ApiProperty({
    type: ProductValueDto,
    isArray: true,
    description: 'One for every product of the family',
  })
  productValues: ProductValueDto[];

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({ default: false, description: CONFIRMED_DESCRIPTION })
  confirmed?: boolean;
}
