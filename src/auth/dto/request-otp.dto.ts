import { Purpose } from '@prisma/client';
import { IsEmail, IsEnum } from 'class-validator';

export class RequestOtpDto {
  @IsEmail({}, { message: 'Please provide a valid email address' })
  email: string;

  @IsEnum(Purpose, { message: 'Invalid OTP type' })
  purpose: Purpose;
}
