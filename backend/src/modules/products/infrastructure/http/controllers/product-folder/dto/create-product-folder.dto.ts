import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDefined,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';

export class CreateProductFolderDto {
  // Present and `null` for the root; `IsOptional` lets `null` through.
  @IsOptional()
  @IsUUID()
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The folder to register it in — null for the root',
    example: null,
  })
  parentId: string | null;

  // Trimmed before validation, so a whitespace-only name or code is a 400
  // on its field rather than the value object's 500.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'شبکه' })
  name: string;

  // Free text, never "/" — the separator full codes are joined with.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @Matches(/^[^/]*$/, { message: 'code must not contain "/"' })
  @ApiProperty({ example: '02' })
  code: string;
}
