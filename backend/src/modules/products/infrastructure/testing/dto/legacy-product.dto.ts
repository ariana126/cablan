import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  ValidateIf,
} from 'class-validator';

/**
 * A product as registered before the system gave codes (issue #148): a name
 * and a code of any text, in a folder or at the root. Without a code it is
 * one registered before the product tree: a name alone, at the root.
 */
export class LegacyProductDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'کابل NYY' })
  name: string;

  /** Stored as it is, two digits or not; required in a folder. */
  @ValidateIf(
    (body: LegacyProductDto, value: unknown) =>
      value !== undefined ||
      (body.folderId !== undefined && body.folderId !== null),
  )
  @IsString()
  @Matches(/^[^/\s][^/]*$/, {
    message: 'code must not start with a space nor contain "/"',
  })
  @ApiPropertyOptional({ example: 'CAT6-01' })
  code?: string;

  /** The folder it sits in — absent or `null` for the root. */
  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({ type: String, nullable: true })
  folderId?: string | null;
}
