import { ApiProperty } from '@nestjs/swagger';
import { IsDefined, IsNotEmpty, IsString } from 'class-validator';

/** `?detailCode=` of a customer's account page. */
export class CustomerAccountQueryDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    description: 'The customer’s detail code',
    example: '02/1/002',
  })
  detailCode: string;
}
