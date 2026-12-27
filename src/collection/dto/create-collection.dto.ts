import { IsString, IsNotEmpty, Matches, MaxLength } from 'class-validator';

export class CreateCollectionDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, {
    message: 'name cannot be blank',
  })
  @MaxLength(50)
  name: string;
}
