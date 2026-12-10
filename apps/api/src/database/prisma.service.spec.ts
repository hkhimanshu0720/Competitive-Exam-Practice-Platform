import { PrismaService } from "./prisma.service";

describe("PrismaService.withOrganizationContext", () => {
  it("sets tenant context transaction-locally before running work", async () => {
    const events: string[] = [];
    const tx = {
      $executeRaw: jest.fn().mockImplementation(async () => {
        events.push("set-tenant");
        return 1;
      })
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<unknown>) => {
        events.push("begin");
        const result = await callback(tx);
        events.push("commit");
        return result;
      })
    };
    const service = new PrismaService();
    Object.assign(service, prisma);
    const work = jest.fn(async () => {
      events.push("work");
      return "scoped-result";
    });

    await expect(service.withOrganizationContext("org-123", work)).resolves.toBe("scoped-result");

    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(work).toHaveBeenCalledWith(tx);
    expect(events).toEqual(["begin", "set-tenant", "work", "commit"]);
  });

  it("sets authenticated user and verified organization values in the same transaction", async () => {
    const calls: unknown[][] = [];
    const tx = { $executeRaw: jest.fn(async (...args: unknown[]) => { calls.push(args); return 1; }) };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const service = new PrismaService();
    Object.assign(service, prisma);
    const work = jest.fn(async () => "user-scoped");

    await expect(service.withUserContext("user-123", work, "org-456")).resolves.toBe("user-scoped");

    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    expect(work).toHaveBeenCalledWith(tx);
    expect(calls[0]?.[1]).toBe("user-123");
    expect(calls[1]?.[1]).toBe("org-456");
  });

  it("clears organization context for authenticated-user bootstrap without a selected tenant", async () => {
    const calls: unknown[][] = [];
    const tx = { $executeRaw: jest.fn(async (...args: unknown[]) => { calls.push(args); return 1; }) };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const service = new PrismaService();
    Object.assign(service, prisma);

    await service.withUserContext("user-123", async () => "user-only");

    expect(calls[0]?.[1]).toBe("user-123");
    expect(calls[1]?.[1]).toBe("");
  });

  it("rejects an invalid authenticated user before opening a transaction", async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new PrismaService();
    Object.assign(service, prisma);

    expect(() => service.withUserContext("", jest.fn())).toThrow("A valid user ID is required");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("does not start a transaction when organization ID is invalid", async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new PrismaService();
    Object.assign(service, prisma);

    expect(() => service.withOrganizationContext("", jest.fn())).toThrow("A valid organization ID is required");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("sets user, empty tenant, and invitation token hash in one transaction", async () => {
    const events: string[] = [];
    const tx = {
      $executeRaw: jest.fn().mockImplementation(async () => {
        events.push("set-context");
        return 1;
      }),
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<unknown>) => {
        events.push("begin");
        const result = await callback(tx);
        events.push("commit");
        return result;
      }),
    };
    const service = new PrismaService();
    Object.assign(service, prisma);
    const work = jest.fn(async () => "invitation-scoped");

    await expect(service.withInvitationTokenContext("user-123", "a".repeat(64), work)).resolves.toBe("invitation-scoped");

    expect(tx.$executeRaw).toHaveBeenCalledTimes(3);
    expect(work).toHaveBeenCalledWith(tx);
    expect(events).toEqual(["begin", "set-context", "set-context", "set-context", "commit"]);
  });

  it("rejects malformed invitation token hashes before opening a transaction", async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new PrismaService();
    Object.assign(service, prisma);

    expect(() => service.withInvitationTokenContext("user-123", "not-a-hash", jest.fn()))
      .toThrow("A valid user ID and invitation token hash are required");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });


  it("sets exact refresh-token hash and clears identity context in one transaction", async () => {
    const calls: unknown[] = [];
    const events: string[] = [];
    const tx = {
      $executeRaw: jest.fn(async (...args: unknown[]) => {
        calls.push(args);
        events.push("set-context");
        return 1;
      }),
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<unknown>) => {
        events.push("begin");
        const result = await callback(tx);
        events.push("commit");
        return result;
      }),
    };
    const service = new PrismaService();
    Object.assign(service, prisma);
    const work = jest.fn(async () => "refresh-scoped");

    await expect(service.withRefreshTokenContext("a".repeat(64), work)).resolves.toBe("refresh-scoped");

    expect(tx.$executeRaw).toHaveBeenCalledTimes(4);
    expect(work).toHaveBeenCalledWith(tx);
    expect(events).toEqual(["begin", "set-context", "set-context", "set-context", "set-context", "commit"]);
    expect(calls).toHaveLength(4);
  });

  it("sets the server-generated next refresh-token hash when rotating", async () => {
    const calls: unknown[][] = [];
    const tx = {
      $executeRaw: jest.fn(async (...args: unknown[]) => {
        calls.push(args);
        return 1;
      }),
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    };
    const service = new PrismaService();
    Object.assign(service, prisma);
    const nextHash = "b".repeat(64);

    await service.withRefreshTokenContext("a".repeat(64), async () => "rotated", nextHash);

    expect(tx.$executeRaw).toHaveBeenCalledTimes(4);
    expect(calls[1]).toBeDefined();
  });

  it("rejects malformed refresh-token hashes before opening a transaction", async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new PrismaService();
    Object.assign(service, prisma);

    expect(() => service.withRefreshTokenContext("not-a-hash", jest.fn()))
      .toThrow("A valid refresh token hash is required");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });


});
