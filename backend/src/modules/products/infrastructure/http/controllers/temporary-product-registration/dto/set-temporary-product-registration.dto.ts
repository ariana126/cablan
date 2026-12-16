import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class SetTemporaryProductRegistrationDto {
  @IsBoolean()
  @ApiProperty({ example: true })
  enabled: boolean;
}
