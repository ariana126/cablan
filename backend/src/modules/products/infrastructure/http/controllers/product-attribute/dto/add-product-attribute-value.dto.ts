import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDefined, IsNotEmpty, IsString } from 'class-validator';

import { asTypedName } from '../../classification.validation';

export class AddProductAttributeValueDto {
  @Transform(asTypedName)
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'مس' })
  name: string;
}
