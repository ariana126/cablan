import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

/**
 * A product as registered before the product tree: a name. Its composition,
 * once given here too, left the product with ADR 0011 — an MI carries it.
 */
export class LegacyProductDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'کابل NYY' })
  name: string;
}
