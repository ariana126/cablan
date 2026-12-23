import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, Max, Min, ValidateIf } from 'class-validator';

import { expectedAmountProperty, whenSent } from './expected-ending.dto';
import { MoveProformaWithReasonDto } from './move-proforma-with-reason.dto';

/** A void or a close: area 1's body, with what the user was shown it would do (area 7b). */
export class EndProformaDto extends MoveProformaWithReasonDto {
  @ValidateIf(whenSent('expectedToCredit'))
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  @ApiPropertyOptional(expectedAmountProperty('toCredit'))
  expectedToCredit?: number;

  @ValidateIf(whenSent('expectedReleased'))
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  @ApiPropertyOptional(expectedAmountProperty('released'))
  expectedReleased?: number;
}
