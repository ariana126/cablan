import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

// Its code and place are the system's, and it has no family: any other field
// is a 400 (`forbidNonWhitelisted`).
export class RegisterTemporaryProductDto {
  // Empty without its closing star, it is refused by the domain as the same
  // 400 `validation-error` on `name`.
  @IsString()
  @ApiProperty({
    example: 'کابل NYY',
    description:
      'Its full name. Stored with " *" at its end, once, whether typed or not',
  })
  name: string;
}
