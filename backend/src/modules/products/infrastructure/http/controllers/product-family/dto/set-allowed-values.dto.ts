import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsUUID,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { CONFIRMED_DESCRIPTION } from '../../classification.validation';
import { AllowedValueDto } from './allowed-value.dto';

const unlessNull = (_: object, value: unknown): boolean => value !== null;

export class SetAllowedValuesDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  attributeId: string;

  @ValidateIf(unlessNull)
  @IsArray()
  @IsUUID(undefined, { each: true })
  @ApiProperty({
    type: [String],
    nullable: true,
    description:
      'The one branch the list is for: a value id for each attribute before this one, in tree order. null: all branches without a list of their own',
  })
  branch: string[] | null;

  @ValidateIf(unlessNull)
  @IsArray()
  @ValidateNested()
  @Type(() => AllowedValueDto)
  @ApiProperty({
    type: [AllowedValueDto],
    nullable: true,
    description:
      'The whole list. null: the branch has no list of its own, and follows the one for all branches',
  })
  values: AllowedValueDto[] | null;

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({ default: false, description: CONFIRMED_DESCRIPTION })
  confirmed?: boolean;
}
