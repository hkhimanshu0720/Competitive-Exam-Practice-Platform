import { IsNotEmpty, IsOptional, IsString } from "class-validator";

export class SaveAnswerDto {
  @IsString()
  testQuestionId!: string;

  // MCQ responses are commonly objects/arrays; integer and numerical answers
  // are JSON numbers or strings. Accept all non-empty JSON value shapes.
  @IsOptional()
  @IsNotEmpty()
  response?: unknown;
}
