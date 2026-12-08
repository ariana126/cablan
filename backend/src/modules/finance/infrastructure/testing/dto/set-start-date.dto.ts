import { IsCalendarDate } from '@finance/infrastructure/http/is-calendar-date.validator';
import { IsString } from 'class-validator';

export class SetStartDateDto {
  @IsString()
  @IsCalendarDate()
  date: string;
}
