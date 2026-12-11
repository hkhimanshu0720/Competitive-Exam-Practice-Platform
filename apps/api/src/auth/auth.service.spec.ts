import { UnauthorizedException } from "@nestjs/common";
import { createHash } from "node:crypto";
import * as argon2 from "argon2";
import { AuthService } from "./auth.service";

describe("AuthService refresh-token lifecycle", () => {
  const token = "presented-refresh-token";
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const nextTokenHash = "b".repeat(64);

  const makeService = () => {
    const tx = {
      authSession: {
        findUnique: jest.fn(),
        updateMany: jest.fn(),
        create: jest.fn(),
      },
    };
    const prisma = {
      withRefreshTokenContext: jest.fn(async (_hash: string, work: (client: typeof tx) => Promise<unknown>) => work(tx)),
      withUserContext: jest.fn(async (_userId: string, work: (client: typeof tx) => Promise<unknown>) => work(tx)),
      authSession: { updateMany: jest.fn() },
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue("new-access-token") };
    const config = { getOrThrow: jest.fn().mockReturnValue("test-secret") };
    const service = new AuthService(prisma as any, jwt as any, config as any);
    return { service, prisma, tx, jwt };
  };

  it("maps a concurrent duplicate-email database conflict to a registration conflict", async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockRejectedValue({ code: "P2002" }),
      },
    };
    const jwt = { signAsync: jest.fn() };
    const config = { getOrThrow: jest.fn().mockReturnValue("test-secret") };
    const service = new AuthService(prisma as any, jwt as any, config as any);

    await expect(service.register({
      email: "student@example.test",
      password: "long-enough-password",
      firstName: "Student",
    })).rejects.toMatchObject({ status: 409 });
    expect(prisma.user.create).toHaveBeenCalled();
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });


  describe("login account-enumeration resistance", () => {
    afterEach(() => jest.restoreAllMocks());

    it("performs Argon2 verification against a dummy hash when the email is unknown", async () => {
      const verify = jest.spyOn(argon2, "verify").mockResolvedValue(false);
      const prisma = { user: { findUnique: jest.fn().mockResolvedValue(null) } };
      const jwt = { signAsync: jest.fn() };
      const config = { getOrThrow: jest.fn().mockReturnValue("test-secret") };
      const service = new AuthService(prisma as any, jwt as any, config as any);

      await expect(service.login({ email: "missing@example.test", password: "wrong-password" })).rejects.toBeInstanceOf(UnauthorizedException);

      expect(verify).toHaveBeenCalledTimes(1);
      expect(verify).toHaveBeenCalledWith(expect.any(String), "wrong-password");
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });

    it("uses the stored password hash for an existing account and returns the same generic failure", async () => {
      const verify = jest.spyOn(argon2, "verify").mockResolvedValue(false);
      const prisma = {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            id: "user-1",
            email: "student@example.test",
            firstName: "Student",
            lastName: null,
            passwordHash: "stored-argon2-hash",
            status: "ACTIVE",
          }),
        },
      };
      const jwt = { signAsync: jest.fn() };
      const config = { getOrThrow: jest.fn().mockReturnValue("test-secret") };
      const service = new AuthService(prisma as any, jwt as any, config as any);

      await expect(service.login({ email: "student@example.test", password: "wrong-password" })).rejects.toMatchObject({
        status: 401,
        message: "Invalid email or password",
      });

      expect(verify).toHaveBeenCalledWith("stored-argon2-hash", "wrong-password");
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });
  });

  it("creates a refresh session inside the authenticated user's database context", async () => {
    const { service, prisma, tx, jwt } = makeService();
    const user = { id: "user-1", email: "student@example.test", firstName: "Student", lastName: null };

    await (service as any).issueSession(user, "test-agent", "127.0.0.1");

    expect(prisma.withUserContext).toHaveBeenCalledWith("user-1", expect.any(Function));
    expect(tx.authSession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "user-1",
        refreshTokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        expiresAt: expect.any(Date),
        userAgent: "test-agent",
        ipAddress: "127.0.0.1",
      }),
    });
    expect(jwt.signAsync).toHaveBeenCalledWith(
      { sub: "user-1", email: "student@example.test" },
      { secret: "test-secret", expiresIn: "15m" },
    );
  });

  it("rotates a valid refresh token exactly once inside its token-scoped transaction", async () => {
    const { service, prisma, tx, jwt } = makeService();
    tx.authSession.findUnique.mockResolvedValue({
      id: "session-1",
      refreshTokenHash: tokenHash,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: "user-1", email: "student@example.test", status: "ACTIVE" },
    });
    tx.authSession.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.refresh(token);

    expect(prisma.withRefreshTokenContext).toHaveBeenCalledWith(tokenHash, expect.any(Function), expect.any(String));
    expect(tx.authSession.findUnique).toHaveBeenCalledWith({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });
    expect(tx.authSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: "session-1", refreshTokenHash: tokenHash, revokedAt: null }),
      data: expect.objectContaining({ refreshTokenHash: expect.any(String), expiresAt: expect.any(Date) }),
    }));
    const rotatedHash = tx.authSession.updateMany.mock.calls[0][0].data.refreshTokenHash;
    expect(rotatedHash).toMatch(/^[a-f0-9]{64}$/);
    expect(rotatedHash).not.toBe(tokenHash);
    expect(result).toEqual({
      accessToken: "new-access-token",
      refreshToken: expect.any(String),
      tokenType: "Bearer",
      expiresIn: 900,
    });
    expect(result.refreshToken).not.toBe(token);
    expect(jwt.signAsync).toHaveBeenCalledWith(
      { sub: "user-1", email: "student@example.test" },
      { secret: "test-secret", expiresIn: "15m" },
    );
  });

  it("rejects a replay when the atomic rotation compare-and-swap updates no row", async () => {
    const { service, tx, jwt } = makeService();
    tx.authSession.findUnique.mockResolvedValue({
      id: "session-1",
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: "user-1", email: "student@example.test", status: "ACTIVE" },
    });
    tx.authSession.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.refresh(token)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it.each([
    ["unknown", null],
    ["revoked", { revokedAt: new Date(), expiresAt: new Date(Date.now() + 60_000), user: { id: "user-1", email: "student@example.test", status: "ACTIVE" } }],
    ["expired", { revokedAt: null, expiresAt: new Date(Date.now() - 60_000), user: { id: "user-1", email: "student@example.test", status: "ACTIVE" } }],
    ["inactive user", { revokedAt: null, expiresAt: new Date(Date.now() + 60_000), user: { id: "user-1", email: "student@example.test", status: "SUSPENDED" } }],
  ])("rejects %s sessions without rotating them", async (_label, session) => {
    const { service, tx, jwt } = makeService();
    tx.authSession.findUnique.mockResolvedValue(session);

    await expect(service.refresh(token)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.authSession.updateMany).not.toHaveBeenCalled();
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it("revokes only the session identified by the presented refresh-token hash on logout", async () => {
    const { service, prisma, tx } = makeService();
    tx.authSession.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.logout(token)).resolves.toEqual({ success: true });

    expect(prisma.withRefreshTokenContext).toHaveBeenCalledWith(tokenHash, expect.any(Function));
    expect(tx.authSession.updateMany).toHaveBeenCalledWith({
      where: { refreshTokenHash: tokenHash, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(prisma.authSession.updateMany).not.toHaveBeenCalled();
  });

  it("does not query sessions when logout receives no token", async () => {
    const { service, prisma, tx } = makeService();

    await expect(service.logout("")).resolves.toEqual({ success: true });
    expect(prisma.withRefreshTokenContext).not.toHaveBeenCalled();
    expect(tx.authSession.updateMany).not.toHaveBeenCalled();
    expect(prisma.authSession.updateMany).not.toHaveBeenCalled();
  });
});
