import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class MoveProductFolderDto {
  @IsOptional()
  @IsUUID()
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The folder to move it into — null for the root',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  parentId: string | null;
}
