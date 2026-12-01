import { IsEnum, IsNumber, IsObject, IsOptional, Max, Min } from "class-validator";
import { QuestionType } from "@prisma/client";

export class CreateQuestionDto {
  @IsEnum(QuestionType)
  type!: QuestionType;

  @IsObject()
  stem!: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  options?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  answerKey?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  explanation?: Record<string, unknown>;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  marks?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  negativeMarks?: number;
}
