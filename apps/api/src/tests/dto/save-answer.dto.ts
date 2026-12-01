import { IsObject, IsOptional, IsString } from "class-validator";
export class SaveAnswerDto {
  @IsString() testQuestionId!: string;
  @IsOptional() @IsObject() response?: Record<string, unknown>;
}
