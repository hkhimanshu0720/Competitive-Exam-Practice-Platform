import { IsEmail, IsIn } from "class-validator";

export class CreateInvitationDto {
  @IsEmail()
  email!: string;

  @IsIn(["STUDENT", "FACULTY"])
  role!: "STUDENT" | "FACULTY";
}
