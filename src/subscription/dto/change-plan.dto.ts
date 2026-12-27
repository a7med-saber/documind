import { Plan } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class ChangePlanDto {
  @IsEnum(Plan)
  plan: Plan;
}
