import { Body, Controller, Headers, Ip, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";

const ACCESS_COOKIE = "pp_access";
const REFRESH_COOKIE = "pp_refresh";
const isProduction = process.env.NODE_ENV === "production";

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.cookie;
  if (!header) return undefined;
  const prefix = `${name}=`;
  const value = header.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  // Refresh tokens are base64url and access tokens are JWTs; neither needs URI decoding.
  // Keep malformed percent-escapes as invalid credentials rather than throwing a URIError.
  return value ? value.slice(prefix.length) : undefined;
}

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("register")
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) response: Response) {
    this.disableCaching(response);
    const session = await this.auth.register(dto);
    this.setSessionCookies(response, session.accessToken, session.refreshToken);
    return { user: session.user };
  }

  @Post("login")
  async login(
    @Body() dto: LoginDto,
    @Headers("user-agent") userAgent: string | undefined,
    @Ip() ipAddress: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.disableCaching(response);
    const session = await this.auth.login(dto, userAgent, ipAddress);
    this.setSessionCookies(response, session.accessToken, session.refreshToken);
    return { user: session.user };
  }

  @Post("refresh")
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.disableCaching(response);
    const refreshToken = readCookie(request, REFRESH_COOKIE);
    const session = await this.auth.refresh(refreshToken ?? "");
    this.setSessionCookies(response, session.accessToken, session.refreshToken);
    return { success: true };
  }

  @Post("logout")
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.disableCaching(response);
    await this.auth.logout(readCookie(request, REFRESH_COOKIE) ?? "");
    response.clearCookie(ACCESS_COOKIE, { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/api/v1" });
    response.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/api/v1/auth" });
    return { success: true };
  }

  private disableCaching(response: Response) {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Pragma", "no-cache");
  }

  private setSessionCookies(response: Response, accessToken: string, refreshToken: string) {
    const common = { httpOnly: true, secure: isProduction, sameSite: "lax" as const };
    response.cookie(ACCESS_COOKIE, accessToken, { ...common, path: "/api/v1", maxAge: 15 * 60 * 1000 });
    response.cookie(REFRESH_COOKIE, refreshToken, { ...common, path: "/api/v1/auth", maxAge: 30 * 24 * 60 * 60 * 1000 });
  }
}
