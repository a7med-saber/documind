import { Plan } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class CreateCheckoutDto {
  @IsEnum(Plan)
  plan: Plan;
}
