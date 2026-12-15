import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateIf,
} from 'class-validator';

import {
  asTypedName,
  CONFIRMED_DESCRIPTION,
  whenSent,
} from '../../classification.validation';

/** What is absent stays. */
export class UpdateProductFamilyDto {
  @Transform(asTypedName)
  @ValidateIf(whenSent)
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({ type: String, example: 'کابل شبکه' })
  name?: string;

  @ValidateIf(whenSent)
  @IsArray()
  @IsUUID(undefined, { each: true })
  @ApiPropertyOptional({
    type: String,
    isArray: true,
    description:
      'All its attributes, in the order the product tree branches by',
  })
  treeOrder?: string[];

  @ValidateIf(whenSent)
  @IsArray()
  @IsUUID(undefined, { each: true })
  @ApiPropertyOptional({
    type: String,
    isArray: true,
    description:
      'All its attributes, in the order automatic names list their values',
  })
  nameOrder?: string[];

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({ default: false, description: CONFIRMED_DESCRIPTION })
  confirmed?: boolean;
}
