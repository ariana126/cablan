import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

import {
  asTypedName,
  CONFIRMED_DESCRIPTION,
} from '../../classification.validation';

export class RenameProductAttributeValueDto {
  @Transform(asTypedName)
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'مس' })
  name: string;

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({ default: false, description: CONFIRMED_DESCRIPTION })
  confirmed?: boolean;
}
