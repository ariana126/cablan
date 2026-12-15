import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';

import {
  asTypedCode,
  codeIsSent,
  TREE_NODE_CODE_DESCRIPTION,
  TREE_NODE_CODE_REFUSAL,
} from '../../tree-node-code.validation';

export class UpdateProductFolderDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'شبکه' })
  name: string;

  /** Its own code — left as it is when absent (issue #148). */
  @Transform(asTypedCode)
  @ValidateIf(codeIsSent)
  @Matches(TreeNodeCode.PATTERN, TREE_NODE_CODE_REFUSAL)
  @ApiPropertyOptional({
    example: '02',
    description: TREE_NODE_CODE_DESCRIPTION,
  })
  code?: string;

  /**
   * The System Admin's confirmation, after a 409 `record-has-dependents`, to
   * correct the name and code of a folder in use anyway, carried into the
   * snapshots of every product below it. Ignored for anyone else.
   */
  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({
    description:
      'System Admin only: correct the name and code of a folder in use, carried into the snapshots of every product below it. Ignored for other roles.',
    example: true,
  })
  applyToRelatedRecords?: boolean;
}
