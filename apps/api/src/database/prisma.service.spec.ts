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

  it("does not start a transaction when organization ID is invalid", async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new PrismaService();
    Object.assign(service, prisma);

    expect(() => service.withOrganizationContext("", jest.fn())).toThrow("A valid organization ID is required");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
