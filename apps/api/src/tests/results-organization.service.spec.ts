import { ResultsService } from "./results.service";

function createPrisma(findMany: jest.Mock) {
  const tx = { testAttempt: { findMany } };
  return {
    tx,
    withOrganizationContext: jest.fn((organizationId: string, work: (client: typeof tx) => Promise<unknown>) => work(tx)),
  };
}

describe("ResultsService.organizationOverview", () => {
  it("scopes institute analytics to the requested organization transaction", async () => {
    const prisma = createPrisma(jest.fn().mockResolvedValue([{
      score: 8,
      testVersion: { testId: "test-1", totalMarks: 10, test: { title: "Institute Mock" } },
    }]));
    const service = new ResultsService(prisma as any);

    const result = await service.organizationOverview("organization-1");

    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-1", expect.any(Function));
    expect(prisma.tx.testAttempt.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { testVersion: { test: { organizationId: "organization-1" } }, status: { in: expect.any(Array) } },
    }));
    expect(result.totalAttempts).toBe(1);
    expect(result.averagePercentage).toBe(80);
    expect(result.tests).toEqual([expect.objectContaining({ testTitle: "Institute Mock", attempts: 1, averagePercentage: 80 })]);
  });

  it("returns empty analytics when the organization has no completed attempts", async () => {
    const prisma = createPrisma(jest.fn().mockResolvedValue([]));
    const service = new ResultsService(prisma as any);

    await expect(service.organizationOverview("empty-organization")).resolves.toEqual({
      totalAttempts: 0, evaluatedAttempts: 0, averagePercentage: 0, tests: [],
    });
    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("empty-organization", expect.any(Function));
    expect(prisma.tx.testAttempt.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ testVersion: { test: { organizationId: "empty-organization" } } }),
    }));
  });

  it("excludes unscored attempts from averages while retaining them in the organization's attempt count", async () => {
    const prisma = createPrisma(jest.fn().mockResolvedValue([
      { score: 8, testVersion: { testId: "test-1", totalMarks: 10, test: { title: "Institute Mock" } } },
      { score: 4, testVersion: { testId: "test-1", totalMarks: 10, test: { title: "Institute Mock" } } },
      { score: null, testVersion: { testId: "test-2", totalMarks: 20, test: { title: "Pending Evaluation" } } },
    ]));
    const service = new ResultsService(prisma as any);

    const result = await service.organizationOverview("organization-a");

    expect(prisma.withOrganizationContext).toHaveBeenCalledWith("organization-a", expect.any(Function));
    expect(prisma.tx.testAttempt.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        testVersion: { test: { organizationId: "organization-a" } },
        status: { in: expect.any(Array) },
      },
    }));
    expect(result).toEqual({
      totalAttempts: 3,
      evaluatedAttempts: 2,
      averagePercentage: 60,
      tests: [{ testTitle: "Institute Mock", attempts: 2, averagePercentage: 60, total: 120 }],
    });
  });

});
