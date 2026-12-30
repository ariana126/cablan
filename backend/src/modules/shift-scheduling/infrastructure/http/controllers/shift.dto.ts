import { ApiProperty } from '@nestjs/swagger';
import { ShiftSpec } from '@shift-scheduling/domain/value/shift-spec.vo';
import { IsNameUpTo } from '@shift-scheduling/infrastructure/http/shift-scheduling.validators';
import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_NAME_LENGTH = 50;

/** Trimmed before it is validated, so a name of spaces alone is a 400. */
export const trimmed = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** One shift of a day, on the Tehran clock; one that ends at or before it starts crosses midnight. */
export class ShiftDto {
  @Transform(trimmed)
  @IsString()
  @IsNameUpTo(MAX_NAME_LENGTH)
  @ApiProperty({
    example: 'صبح',
    minLength: 1,
    maxLength: MAX_NAME_LENGTH,
    description: '«صبح», «عصر», «شب», «تعطیل», or any custom name',
  })
  name: string;

  @Matches(CLOCK_TIME)
  @ApiProperty({ example: '06:00', description: 'HH:mm, 00:00–23:59' })
  from: string;

  @Matches(CLOCK_TIME)
  @ApiProperty({ example: '18:00', description: 'HH:mm, 00:00–23:59' })
  to: string;
}

export function shiftSpecsOf(shifts: readonly ShiftDto[]): ShiftSpec[] {
  return shifts.map((shift) => ShiftSpec.fromSnapshot(shift));
}
