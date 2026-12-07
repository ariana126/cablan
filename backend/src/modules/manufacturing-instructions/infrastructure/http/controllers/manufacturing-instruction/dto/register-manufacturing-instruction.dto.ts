import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsPositive,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class RegisterMiComponentDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  componentId: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('all', { each: true })
  @ApiProperty({
    type: String,
    isArray: true,
    example: ['550e8400-e29b-41d4-a716-446655440002'],
  })
  materialIds: string[];
}

/** A manufacturing instruction («روش تولید»): the recipe of a product (ADR 0011). */
export class RegisterManufacturingInstructionDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  productId: string;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'MI-100' })
  miCode: string;

  @IsNumber()
  @IsPositive()
  @ApiProperty({
    example: 305,
    minimum: 0,
    exclusiveMinimum: true,
    description: 'Cable length per drum, more than zero',
  })
  standardLength: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RegisterMiComponentDto)
  @ApiProperty({
    type: RegisterMiComponentDto,
    isArray: true,
    description: 'Its components, each with its materials, in this order',
  })
  components: RegisterMiComponentDto[];
}
