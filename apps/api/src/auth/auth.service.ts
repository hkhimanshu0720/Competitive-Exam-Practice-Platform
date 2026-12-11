import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "../database/prisma.service";
import * as argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

@Injectable()
export class AuthService {
  // Generate a process-local dummy hash at startup so unknown and inactive accounts
  // still pay the Argon2 verification cost without adding first-request latency.
  private readonly dummyPasswordHash = argon2.hash(randomBytes(32).toString("hex"), { type: argon2.argon2id });

  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService, private readonly config: ConfigService) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) throw new ConflictException("An account with this email already exists");
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    let user;
    try {
      user = await this.prisma.user.create({
        data: { email, passwordHash, firstName: dto.firstName.trim(), lastName: dto.lastName?.trim() || null },
        select: { id: true, email: true, firstName: true, lastName: true },
      });
    } catch (error) {
      // The unique email constraint is the final authority if two registrations race.
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        throw new ConflictException("An account with this email already exists");
      }
      throw error;
    }
    return this.issueSession(user);
  }

  async login(dto: LoginDto, userAgent?: string, ipAddress?: string) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.trim().toLowerCase() } });
    const passwordHash = user?.passwordHash ?? await this.dummyPasswordHash;
    const passwordValid = await argon2.verify(passwordHash, dto.password);
    if (!user || user.status !== "ACTIVE" || !passwordValid) {
      throw new UnauthorizedException("Invalid email or password");
    }
    return this.issueSession({ id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName }, userAgent, ipAddress);
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) throw new UnauthorizedException("Refresh token is required");
    const tokenHash = hashToken(refreshToken);
    const nextToken = randomBytes(48).toString("base64url");
    const nextTokenHash = hashToken(nextToken);
    const nextExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    // The exact presented token hash scopes the bootstrap read and rotation
    // in one transaction, so a future AuthSession RLS policy can fail closed.
    const rotatedSession = await this.prisma.withRefreshTokenContext(tokenHash, async (tx) => {
      const session = await tx.authSession.findUnique({
        where: { refreshTokenHash: tokenHash },
        include: { user: true },
      });
      if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== "ACTIVE") {
        throw new UnauthorizedException("Refresh token is invalid or expired");
      }

      // Compare-and-swap prevents a refresh token from being rotated twice.
      const rotated = await tx.authSession.updateMany({
        where: { id: session.id, refreshTokenHash: tokenHash, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { refreshTokenHash: nextTokenHash, expiresAt: nextExpiry },
      });
      if (rotated.count !== 1) {
        throw new UnauthorizedException("Refresh token has already been used or revoked");
      }
      return { userId: session.user.id, email: session.user.email };
    }, nextTokenHash);

    const accessToken = await this.signAccessToken(rotatedSession.userId, rotatedSession.email);
    return { accessToken, refreshToken: nextToken, tokenType: "Bearer", expiresIn: 900 };
  }

  async logout(refreshToken: string) {
    if (refreshToken) {
      const tokenHash = hashToken(refreshToken);
      await this.prisma.withRefreshTokenContext(tokenHash, async (tx) => {
        await tx.authSession.updateMany({
          where: { refreshTokenHash: tokenHash, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      });
    }
    return { success: true };
  }

  private async issueSession(user: { id: string; email: string; firstName: string; lastName: string | null }, userAgent?: string, ipAddress?: string) {
    const refreshToken = randomBytes(48).toString("base64url");
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await this.prisma.withUserContext(user.id, async (tx) => {
      await tx.authSession.create({
        data: { userId: user.id, refreshTokenHash: hashToken(refreshToken), expiresAt, userAgent, ipAddress },
      });
    });
    const accessToken = await this.signAccessToken(user.id, user.email);
    return { user, accessToken, refreshToken, tokenType: "Bearer", expiresIn: 900 };
  }

  private signAccessToken(sub: string, email: string) {
    return this.jwt.signAsync({ sub, email }, { secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"), expiresIn: "15m" });
  }
}
