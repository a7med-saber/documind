import { IsIn, IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class CreateUploadUrlDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsIn(['application/pdf'])
  mimeType: string;

  @IsInt()
  @Min(1)
  size: number;
}
