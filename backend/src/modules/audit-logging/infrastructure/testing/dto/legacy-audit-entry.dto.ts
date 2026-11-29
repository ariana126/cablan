import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsString,
  ValidateNested,
} from 'class-validator';

export class LegacyAuditChangeDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'brand' })
  field: string;

  @IsString()
  @ApiProperty({ example: 'لگراند' })
  previousValue: string;

  @IsString()
  @ApiProperty({ example: 'نگزنس' })
  newValue: string;
}

// An audit entry as an earlier version of the app wrote it (issue #142: a
// standard BOM edit with a `brand` line, which no edit produces any more).
export class LegacyAuditEntryDto {
  @IsISO8601()
  @ApiProperty({ example: '2025-01-15T08:30:00.000Z' })
  occurredAt: string;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    example: 'mostafa',
    description: 'The username of the user the entry is written as',
  })
  actorUsername: string;

  @IsEnum(AuditRecordType)
  @ApiProperty({
    enum: AuditRecordType,
    enumName: 'AuditRecordType',
    example: AuditRecordType.StandardBom,
  })
  recordType: AuditRecordType;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440003' })
  recordId: string;

  @IsEnum(AuditAction)
  @ApiProperty({
    enum: AuditAction,
    enumName: 'AuditAction',
    example: AuditAction.Edited,
  })
  action: AuditAction;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LegacyAuditChangeDto)
  @ApiProperty({ type: LegacyAuditChangeDto, isArray: true })
  changes: LegacyAuditChangeDto[];
}
