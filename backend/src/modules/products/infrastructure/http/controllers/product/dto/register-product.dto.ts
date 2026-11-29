import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsDefined,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';

// Nested component/material names are validated here the same way a
// top-level `RegisterComponentDto`/`RegisterMaterialDto` name is — so an
// empty nested name is rejected as an ordinary 400 validation error before
// `ProductCompositionFactory` ever builds a `ComponentName`/`MaterialName`
// from it (which would otherwise throw a plain, unmapped `Error`). See
// src/modules/products/CLAUDE.md.
//
// The "at least one component"/"at least one material" invariants are
// deliberately *not* enforced here with an array-length validator: those are
// this module's own business rules
// (`ProductMustHaveAtLeastOneComponent`/`ProductComponentMustHaveAtLeastOneMaterial`),
// surfaced as their own problem type rather than a generic validation error.
export class RegisterProductMaterialDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'Steel Rod' })
  name: string;
}

export class RegisterProductComponentDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'Bolt' })
  name: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RegisterProductMaterialDto)
  @ApiProperty({ type: RegisterProductMaterialDto, isArray: true })
  materials: RegisterProductMaterialDto[];
}

export class RegisterProductDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'Widget' })
  name: string;

  /** Its own code in the product tree. */
  // Trimmed before validation, so a whitespace-only code is a 400 on `code`;
  // free text, never "/" — the separator full codes are joined with.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @Matches(/^[^/]*$/, { message: 'code must not contain "/"' })
  @ApiProperty({
    example: '7',
    description:
      'Its own code in the product tree: free text without "/"; leading zeros kept, Persian digits stored as English ones',
  })
  code: string;

  /** The folder to register it in — absent or `null` for the root. */
  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The folder of the product tree to register it in — absent or null for the root',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  folderId?: string | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RegisterProductComponentDto)
  @ApiProperty({ type: RegisterProductComponentDto, isArray: true })
  components: RegisterProductComponentDto[];
}
