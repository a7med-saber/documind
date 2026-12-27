import { Plan } from '@prisma/client';

export const FREE_CREDITS = 10_000;

export const PLAN_CREDITS = {
  [Plan.FREE]: 10_000,
  [Plan.PRO]: 500_000,
  [Plan.MAX]: 10_000_000,
} as const;
