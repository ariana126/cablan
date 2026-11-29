import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export class UpdateProductFolderDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'شبکه' })
  name: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @Matches(/^[^/]*$/, { message: 'code must not contain "/"' })
  @ApiProperty({ example: '02' })
  code: string;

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
