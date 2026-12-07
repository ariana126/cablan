import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ProductNamingValue } from '@products/domain/value/product-naming.vo';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';

import { PRODUCT_NAMINGS } from './register-product.dto';

// No composition since ADR 0011: `components`, `replacesId` and
// `standardWeights` moved to the MI's edit with it.
export class UpdateProductDto {
  // Issue #141: may be empty — a path-named product without a closing
  // phrase. An empty full name is refused by the domain as the same 400
  // `validation-error` on `name`.
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    example: 'Gadget',
    description:
      "Named by path: its closing phrase after its folders' names, possibly empty (not at the root). Named by hand: its whole full name, never empty",
  })
  name?: string;

  /**
   * How its full name is made (issue #141) — left as it is when absent. A
   * change of it is an edit of its name: refused while it is in use, but for
   * the System Admin's confirmed correction.
   */
  @IsOptional()
  @IsEnum(PRODUCT_NAMINGS)
  @ApiPropertyOptional({
    enum: Object.values(PRODUCT_NAMINGS),
    description:
      "How its full name is made: 'path' — its folders' names and its name, joined by a space; 'manual' — its name, whole. Absent keeps it as it is",
  })
  naming?: ProductNamingValue;

  /** Its own code in the product tree — required, like a material's. */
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

  /**
   * The folder of the product tree it goes to: absent leaves it where it
   * is, `null` is the root, another folder is a move.
   */
  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The folder of the product tree it goes to: absent leaves it where it is, null is the root, another folder moves it',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  folderId?: string | null;

  /**
   * Issue #110: the System Admin's confirmation, after a 409
   * `record-has-dependents`, to correct its name anyway and carry the
   * correction into every related record and snapshot. Ignored for anyone
   * else, and refused (the same 409) when the edit changes anything else.
   */
  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({
    description:
      'System Admin only: apply the correction of its name, code or folder to every related record and history. Ignored for other roles.',
    example: true,
  })
  applyToRelatedRecords?: boolean;
}
