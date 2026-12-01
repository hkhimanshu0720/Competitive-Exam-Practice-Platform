import { Type } from "class-transformer";
import { ArrayMinSize, IsArray, IsInt, IsOptional, IsString, Max, Min, ValidateNested } from "class-validator";
export class CreateTestQuestionDto {
  @IsString() questionId!: string;
  @IsInt() @Min(1) position!: number;
  @IsOptional() @IsInt() @Min(0) @Max(1000) marks?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1000) negativeMarks?: number;
}
export class CreateTestSectionDto {
  @IsString() title!: string;
  @IsInt() @Min(1) position!: number;
  @IsOptional() @IsInt() @Min(1) durationSecs?: number;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => CreateTestQuestionDto)
  questions!: CreateTestQuestionDto[];
}
export class CreateTestDto {
  @IsString() title!: string;
  @IsOptional() @IsString() description?: string;
  @IsInt() @Min(60) @Max(86400) durationSecs!: number;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => CreateTestSectionDto)
  sections!: CreateTestSectionDto[];
}
