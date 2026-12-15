import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ProductNamingValue } from '@products/domain/value/product-naming.vo';
import {
  IsDefined,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

/** The two ways a product's full name is made (issue #141). */
export const PRODUCT_NAMINGS: Readonly<
  Record<ProductNamingValue, ProductNamingValue>
> = { path: 'path', manual: 'manual' };

// A product's place and name in the product tree. It holds no composition
// since ADR 0011 — its recipe is its MIs' — so a body sending `components`
// is a 400 like any unknown property (`forbidNonWhitelisted`), and so is one
// sending `code`: the system gives it (issue #148).
export class RegisterProductDto {
  // Issue #141: may be empty — a path-named product without a closing
  // phrase. An empty full name (at the root, or named by hand) is refused by
  // the domain as the same 400 `validation-error` on `name`.
  @IsDefined()
  @IsString()
  @ApiProperty({
    example: 'LEGRAND',
    description:
      "Named by path: its closing phrase after its folders' names, possibly empty (not at the root). Named by hand: its whole full name, never empty",
  })
  name: string;

  /** How its full name is made (issue #141) — by path unless given. */
  @IsOptional()
  @IsEnum(PRODUCT_NAMINGS)
  @ApiPropertyOptional({
    enum: Object.values(PRODUCT_NAMINGS),
    default: 'path',
    description:
      "How its full name is made: 'path' — its folders' names and its name, joined by a space; 'manual' — its name, whole. Its full code is its path's either way",
  })
  naming?: ProductNamingValue;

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
}
