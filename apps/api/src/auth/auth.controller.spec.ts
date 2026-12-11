import type { Response } from "express";
import { AuthController } from "./auth.controller";

describe("AuthController session cookies", () => {
  const makeResponse = () => ({
    cookie: jest.fn(),
    clearCookie: jest.fn(),
  }) as unknown as Response & {
    cookie: jest.Mock;
    clearCookie: jest.Mock;
  };

  it("issues HttpOnly access and refresh cookies after login without returning tokens", async () => {
    const auth = {
      login: jest.fn().mockResolvedValue({
        user: { id: "user-1", email: "student@example.test" },
        accessToken: "access-token",
        refreshToken: "refresh-token",
      }),
    };
    const controller = new AuthController(auth as any);
    const response = makeResponse();

    const result = await controller.login(
      { email: "student@example.test", password: "password" } as any,
      "test-agent",
      "127.0.0.1",
      response,
    );

    expect(result).toEqual({ user: { id: "user-1", email: "student@example.test" } });
    expect(response.cookie).toHaveBeenCalledWith("pp_access", "access-token", expect.objectContaining({
      httpOnly: true,
      sameSite: "lax",
      path: "/api/v1",
      maxAge: 15 * 60 * 1000,
    }));
    expect(response.cookie).toHaveBeenCalledWith("pp_refresh", "refresh-token", expect.objectContaining({
      httpOnly: true,
      sameSite: "lax",
      path: "/api/v1/auth",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    }));
    expect(JSON.stringify(result)).not.toContain("access-token");
    expect(JSON.stringify(result)).not.toContain("refresh-token");
  });

  it("passes the raw refresh cookie to the auth service without URI decoding", async () => {
    const auth = {
      refresh: jest.fn().mockResolvedValue({
        accessToken: "new-access",
        refreshToken: "new-refresh",
      }),
    };
    const controller = new AuthController(auth as any);
    const response = makeResponse();

    await expect(controller.refresh({
      headers: { cookie: "other=value; pp_refresh=malformed%ZZtoken" },
    } as any, response)).resolves.toEqual({ success: true });

    expect(auth.refresh).toHaveBeenCalledWith("malformed%ZZtoken");
    expect(response.cookie).toHaveBeenCalledTimes(2);
  });

  it("rejects a refresh request when the refresh cookie is absent", async () => {
    const auth = { refresh: jest.fn().mockRejectedValue(new Error("Refresh token is required")) };
    const controller = new AuthController(auth as any);

    await expect(controller.refresh({ headers: {} } as any, makeResponse())).rejects.toThrow(
      "Refresh token is required",
    );
    expect(auth.refresh).toHaveBeenCalledWith("");
  });

  it("revokes the presented refresh cookie and clears both scoped cookies on logout", async () => {
    const auth = { logout: jest.fn().mockResolvedValue({ success: true }) };
    const controller = new AuthController(auth as any);
    const response = makeResponse();

    await expect(controller.logout({
      headers: { cookie: "pp_refresh=presented-token" },
    } as any, response)).resolves.toEqual({ success: true });

    expect(auth.logout).toHaveBeenCalledWith("presented-token");
    expect(response.clearCookie).toHaveBeenCalledWith("pp_access", expect.objectContaining({
      httpOnly: true,
      sameSite: "lax",
      path: "/api/v1",
    }));
    expect(response.clearCookie).toHaveBeenCalledWith("pp_refresh", expect.objectContaining({
      httpOnly: true,
      sameSite: "lax",
      path: "/api/v1/auth",
    }));
  });
});
