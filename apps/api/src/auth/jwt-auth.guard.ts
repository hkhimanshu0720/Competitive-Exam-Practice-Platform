import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly config: ConfigService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authorization = request.headers?.authorization as string | undefined;
    const [scheme, bearerToken] = authorization?.split(" ") ?? [];
    const cookieHeader = request.headers?.cookie as string | undefined;
    const accessCookie = cookieHeader
      ?.split(";")
      .map((part: string) => part.trim())
      .find((part: string) => part.startsWith("pp_access="))
      ?.slice("pp_access=".length);
    const token = scheme === "Bearer" && bearerToken ? bearerToken : accessCookie;
    if (!token) throw new UnauthorizedException("Authentication required");
    try {
      const payload = await this.jwt.verifyAsync(token, { secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET") });
      if (
        !payload ||
        typeof payload.sub !== "string" ||
        payload.sub.length === 0 ||
        typeof payload.email !== "string" ||
        payload.email.length === 0
      ) {
        throw new UnauthorizedException("Access session is invalid or expired");
      }
      request.user = { id: payload.sub, email: payload.email };
      return true;
    } catch {
      throw new UnauthorizedException("Access session is invalid or expired");
    }
  }
}
