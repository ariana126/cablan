import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class EditMiMaterialDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440002' })
  materialId: string;

  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    description:
      'The material of the MI this one replaces (issue #136, the System Admin’s correction of an MI in use)',
  })
  replacesMaterialId?: string;
}

export class EditMiComponentDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  componentId: string;

  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    description: 'The component of the MI this one replaces (issue #136)',
  })
  replacesComponentId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => EditMiMaterialDto)
  @ApiProperty({ type: EditMiMaterialDto, isArray: true })
  materials: EditMiMaterialDto[];
}

/** A standard weight a correction's added line takes in one standard BOM of the MI. */
export class StandardWeightDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440003' })
  standardBomId: string;

  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  componentId: string;

  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440002' })
  materialId: string;

  @IsNumber()
  @IsPositive()
  @ApiProperty({ example: 12.5, minimum: 0, exclusiveMinimum: true })
  weight: number;
}

/**
 * An edit of an MI, every field left as it is when absent. On an MI in use,
 * a pure reorder is every writer's; anything else is the System Admin's
 * correction, confirmed with `applyToRelatedRecords` (issues #110, #136).
 */
export class UpdateManufacturingInstructionDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({ example: 'MI-101' })
  miCode?: string;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  @ApiPropertyOptional({ example: 500, minimum: 0, exclusiveMinimum: true })
  standardLength?: number;

  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    description: 'Never changes on an MI in use',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  productId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => EditMiComponentDto)
  @ApiPropertyOptional({
    type: EditMiComponentDto,
    isArray: true,
    description: 'The whole composition, in its new order',
  })
  components?: EditMiComponentDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StandardWeightDto)
  @ApiPropertyOptional({
    type: StandardWeightDto,
    isArray: true,
    description:
      'A correction’s added line weighed in every standard BOM of the MI (issue #136)',
  })
  standardWeights?: StandardWeightDto[];

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({
    description:
      "The System Admin's confirmation that a correction of an MI in use is carried into the records using it",
  })
  applyToRelatedRecords?: boolean;
}
