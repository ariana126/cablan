import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

import { RegisterStandardBomDto } from '../../http/controllers/standard-bom/dto/register-standard-bom.dto';

// `POST /standard-boms`'s body plus the brand a standard BOM carried before
// issue #142 moved it into its product's name.
export class LegacyStandardBomDto extends RegisterStandardBomDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    example: 'legrand',
    description: 'The brand, kept as legacy_brand for the carry-over',
  })
  brand: string;
}
