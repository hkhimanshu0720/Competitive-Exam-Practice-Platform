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

  it("sets authenticated user and optional organization context in the same transaction", async () => {
    const calls: unknown[] = [];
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
    expect(calls).toHaveLength(2);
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
});
