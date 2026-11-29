import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsNotEmpty, IsString, ValidateNested } from 'class-validator';

import { RegisterProductComponentDto } from '../../http/controllers/product/dto/register-product.dto';

/** A product as registered before the product tree: a name and a composition. */
export class LegacyProductDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'کابل NYY' })
  name: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RegisterProductComponentDto)
  @ApiProperty({ type: RegisterProductComponentDto, isArray: true })
  components: RegisterProductComponentDto[];
}
