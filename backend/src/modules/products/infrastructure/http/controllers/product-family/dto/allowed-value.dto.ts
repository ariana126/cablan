import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsUUID } from 'class-validator';

/** A value a family allows. */
export class AllowedValueDto {
  @IsUUID()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440002' })
  valueId: string;

  @IsBoolean()
  @ApiProperty({
    example: true,
    description: 'Whether it is part of an automatically named product’s name',
  })
  showInName: boolean;
}
