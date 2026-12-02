import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsInt, IsOptional, IsString, Max, Min } from "class-validator";

export class CreateTestAssignmentDto {
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsInt() @Min(1) @Max(20) maxAttempts?: number;
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(500) @IsString({ each: true }) studentIds?: string[];
  @IsOptional() @IsBoolean() assignToAllStudents?: boolean;
}
