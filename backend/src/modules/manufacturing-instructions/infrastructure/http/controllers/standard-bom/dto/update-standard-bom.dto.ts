import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

import { StandardBomWeightDto } from './register-standard-bom.dto';

/**
 * An edit of a standard BOM: its weights, description and «فعال» flag, each
 * left as it is when absent. Its MI never changes: it may be sent, and its
 * own is no change.
 */
export class UpdateStandardBomDto {
  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440004',
    description:
      'Its own MI is no change; another is a 400 standard-bom-manufacturing-instruction-immutable, or a 409 record-has-dependents while a daily BOM is pinned to it',
  })
  manufacturingInstructionId?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'Updated description' })
  description?: string;

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({
    example: false,
    description: '«فعال»: the sales flag',
  })
  active?: boolean;

  // No minimum here: weighing no line is a change of its lines, refused by
  // the edit itself — 409 record-has-dependents on a standard BOM in use,
  // 400 standard-bom-weight-missing otherwise.
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StandardBomWeightDto)
  @ApiPropertyOptional({
    type: StandardBomWeightDto,
    isArray: true,
    description:
      "New weights, again for exactly each of its MI's lines. Another set of lines (none included) is a 409 record-has-dependents on a standard BOM in use, a 400 otherwise",
  })
  weights?: StandardBomWeightDto[];
}
