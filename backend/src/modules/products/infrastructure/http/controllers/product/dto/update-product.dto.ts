import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  PRODUCT_NAMINGS,
  type ProductNaming,
} from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';

import { whenSent } from '../../classification.validation';
import {
  asTypedCode,
  TREE_NODE_CODE_DESCRIPTION,
  TREE_NODE_CODE_REFUSAL,
} from '../../tree-node-code.validation';

/** What is absent stays. Its family, values and folder never change. */
export class UpdateProductDto {
  @ValidateIf(whenSent)
  @IsEnum(PRODUCT_NAMINGS)
  @ApiPropertyOptional({
    enum: PRODUCT_NAMINGS,
    description:
      "How its full name is made: 'automatic' — its family's name and its values; 'manual' — `name`, whole. A product without a family is manually named",
  })
  naming?: ProductNaming;

  // Empty or missing when needed, or sent when not, is refused by the domain
  // as the same 400 `validation-error` on `name`.
  @ValidateIf(whenSent)
  @IsString()
  @ApiPropertyOptional({
    example: 'کابل شبکه ویژه',
    description: 'The full name of a manually named product, and only of one',
  })
  name?: string;

  @Transform(asTypedCode)
  @ValidateIf(whenSent)
  @Matches(TreeNodeCode.PATTERN, TREE_NODE_CODE_REFUSAL)
  @ApiPropertyOptional({
    example: '07',
    description: `${TREE_NODE_CODE_DESCRIPTION}. Absent keeps the one it has`,
  })
  code?: string;

  /**
   * Issue #110: the System Admin's confirmation, after a 409
   * `record-has-dependents`, to correct a product in use anyway and carry the
   * correction into every related record and snapshot. Ignored for anyone
   * else.
   */
  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({
    description:
      'System Admin only: apply the correction of its name or code to every related record and history. Ignored for other roles.',
    example: true,
  })
  applyToRelatedRecords?: boolean;
}
