import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

/** A shift of the factory's calendar, as this module's reads take and echo it. */
export class MaintenanceShiftFilterDto {
  // The Jalali date its shift day started on, as the calendar gives it. One
  // that doesn't exist is no error: it matches nothing.
  @Matches(/^\d{4}\/\d{2}\/\d{2}$/)
  @ApiProperty({
    example: '1405/10/16',
    pattern: String.raw`^\d{4}/\d{2}/\d{2}$`,
  })
  date: string;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'شب' })
  name: string;
}
