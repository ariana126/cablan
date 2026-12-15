import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsDefined,
  IsNotEmpty,
  IsString,
  IsUUID,
  ValidateIf,
} from 'class-validator';

import { asTypedName, whenSent } from '../../classification.validation';

export class RegisterProductFamilyDto {
  @Transform(asTypedName)
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'کابل شبکه' })
  name: string;

  @IsArray()
  @IsUUID(undefined, { each: true })
  @ApiProperty({
    type: String,
    isArray: true,
    description: 'Its attributes, in the order the product tree branches by',
    example: ['550e8400-e29b-41d4-a716-446655440001'],
  })
  attributeIds: string[];

  @ValidateIf(whenSent)
  @IsArray()
  @IsUUID(undefined, { each: true })
  @ApiPropertyOptional({
    type: String,
    isArray: true,
    description:
      'The same attributes, in the order automatic names list their values. Absent: the tree order',
  })
  nameOrder?: string[];
}
