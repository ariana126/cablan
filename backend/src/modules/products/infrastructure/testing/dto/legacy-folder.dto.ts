import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';

/** A folder as stored before the system gave codes (issue #148). */
export class LegacyFolderDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'شبکه' })
  name: string;

  /** Stored as it is, two digits or not. */
  @IsString()
  @Matches(/^[^/\s][^/]*$/, {
    message: 'code must not start with a space nor contain "/"',
  })
  @ApiProperty({ example: 'tmp-3' })
  code: string;

  /** The folder it sits in — absent or `null` for the root. */
  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({ type: String, nullable: true })
  parentId?: string | null;
}
