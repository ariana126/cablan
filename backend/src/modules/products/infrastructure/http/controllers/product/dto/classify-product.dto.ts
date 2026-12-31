import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

import { ClassifiedProductDto } from './classified-product.dto';

/** What a product without a family becomes; its folder and code follow from it. */
export class ClassifyProductDto extends ClassifiedProductDto {
  /**
   * The System Admin's confirmation, after a 409 `record-has-dependents`, to
   * classify a product in use anyway and carry its new full name and code into
   * every related record and snapshot. Ignored for anyone else.
   */
  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({
    description:
      'System Admin only: apply its new full name and code to every related record and history. Ignored for other roles.',
    example: true,
  })
  applyToRelatedRecords?: boolean;
}
