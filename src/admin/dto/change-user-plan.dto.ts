import { Plan } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class ChangeUserPlanDto {
  @IsEnum(Plan)
  plan: Plan;
}
