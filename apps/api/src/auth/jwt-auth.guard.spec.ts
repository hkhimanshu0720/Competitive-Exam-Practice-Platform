import { UnauthorizedException } from "@nestjs/common";
import { JwtAuthGuard } from "./jwt-auth.guard";

describe("JwtAuthGuard", () => {
  const makeContext = (headers: Record<string, string> = {}) => {
    const request: any = { headers };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as any;
    return { context, request };
  };

  const makeGuard = (payload: any) => {
    const jwt = { verifyAsync: jest.fn().mockResolvedValue(payload) };
    const config = { getOrThrow: jest.fn().mockReturnValue("test-secret") };
    return { guard: new JwtAuthGuard(jwt as any, config as any), jwt, config };
  };

  it("sets the authenticated user only from a token with non-empty subject and email claims", async () => {
    const { guard, jwt, config } = makeGuard({ sub: "user-1", email: "student@example.test" });
    const { context, request } = makeContext({ authorization: "Bearer valid-token" });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ id: "user-1", email: "student@example.test" });
    expect(jwt.verifyAsync).toHaveBeenCalledWith("valid-token", { secret: "test-secret" });
    expect(config.getOrThrow).toHaveBeenCalledWith("JWT_ACCESS_SECRET");
  });

  it.each([
    ["missing subject", { email: "student@example.test" }],
    ["empty subject", { sub: "", email: "student@example.test" }],
    ["missing email", { sub: "user-1" }],
    ["non-string email", { sub: "user-1", email: 42 }],
    ["empty email", { sub: "user-1", email: "" }],
  ])("rejects a signed token with %s", async (_label, payload) => {
    const { guard } = makeGuard(payload);
    const { context, request } = makeContext({ authorization: "Bearer signed-token" });

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(request.user).toBeUndefined();
  });

  it("rejects requests without a bearer token or access cookie", async () => {
    const { guard, jwt } = makeGuard({ sub: "user-1", email: "student@example.test" });
    const { context } = makeContext();

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
  });

  it("supports the HttpOnly access cookie", async () => {
    const { guard } = makeGuard({ sub: "user-1", email: "student@example.test" });
    const { context, request } = makeContext({ cookie: "other=value; pp_access=cookie-token" });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user.id).toBe("user-1");
  });

  it("rejects tokens that fail cryptographic or expiry verification", async () => {
    const { guard } = makeGuard(null);
    const { context } = makeContext({ authorization: "Bearer expired-token" });
    const jwt = (guard as any).jwt;
    jwt.verifyAsync.mockRejectedValue(new Error("jwt expired"));

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 401,
      message: "Access session is invalid or expired",
    });
  });
});
