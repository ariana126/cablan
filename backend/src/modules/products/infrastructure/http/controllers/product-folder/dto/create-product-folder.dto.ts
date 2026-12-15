import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDefined,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

// No `code`: the system gives it (issue #148), so a body sending one is a 400
// like any unknown property.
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

  // Trimmed before validation, so a whitespace-only name is a 400 on
  // its field rather than the value object's 500.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'شبکه' })
  name: string;
}
