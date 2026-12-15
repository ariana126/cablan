import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, Matches } from 'class-validator';

import {
  asTypedCode,
  TREE_NODE_CODE_DESCRIPTION,
  TREE_NODE_CODE_REFUSAL,
} from '../../tree-node-code.validation';

// Its name is its family's or its value's (issue #149), so a body sending one
// is a 400 like any unknown property.
export class UpdateProductFolderDto {
  @Transform(asTypedCode)
  @Matches(TreeNodeCode.PATTERN, TREE_NODE_CODE_REFUSAL)
  @ApiProperty({ example: '02', description: TREE_NODE_CODE_DESCRIPTION })
  code: string;

  /**
   * The System Admin's confirmation, after a 409 `record-has-dependents`, to
   * correct the code of a folder in use anyway, carried into the snapshots of
   * every product below it.
   */
  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({
    description:
      'Correct the code of a folder in use, carried into the snapshots of every product below it.',
    example: true,
  })
  applyToRelatedRecords?: boolean;
}
