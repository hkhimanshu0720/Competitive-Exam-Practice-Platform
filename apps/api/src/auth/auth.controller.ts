import { Body, Controller, Headers, Ip, Post } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("register")
  register(@Body() dto: RegisterDto) { return this.auth.register(dto); }

  @Post("login")
  login(@Body() dto: LoginDto, @Headers("user-agent") userAgent?: string, @Ip() ipAddress?: string) {
    return this.auth.login(dto, userAgent, ipAddress);
  }

  @Post("refresh")
  refresh(@Body("refreshToken") refreshToken: string) { return this.auth.refresh(refreshToken); }

  @Post("logout")
  logout(@Body("refreshToken") refreshToken: string) { return this.auth.logout(refreshToken); }
}
