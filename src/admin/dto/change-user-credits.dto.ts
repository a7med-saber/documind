import { IsInt, NotEquals } from 'class-validator';

export class ChangeUserCreditsDto {
  @IsInt()
  @NotEquals(0)
  amount: number;
}
