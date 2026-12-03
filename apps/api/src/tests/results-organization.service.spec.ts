import { ResultsService } from "./results.service";

describe("ResultsService.organizationOverview", () => {
  it("scopes institute analytics to the requested organization", async () => {
    const prisma = {
      testAttempt: {
        findMany: jest.fn().mockResolvedValue([
          {
            score: 8,
            testVersion: {
              testId: "test-1",
              totalMarks: 10,
              test: { title: "Institute Mock" }
            }
          }
        ])
      }
    };
    const service = new ResultsService(prisma as any);

    const result = await service.organizationOverview("organization-1");

    expect(prisma.testAttempt.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        testVersion: { test: { organizationId: "organization-1" } },
        status: { in: expect.any(Array) }
      }
    }));
    expect(result.totalAttempts).toBe(1);
    expect(result.averagePercentage).toBe(80);
    expect(result.tests).toEqual([expect.objectContaining({
      testTitle: "Institute Mock",
      attempts: 1,
      averagePercentage: 80
    })]);
  });

  it("returns empty analytics when the organization has no completed attempts", async () => {
    const prisma = { testAttempt: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new ResultsService(prisma as any);

    await expect(service.organizationOverview("empty-organization")).resolves.toEqual({
      totalAttempts: 0,
      evaluatedAttempts: 0,
      averagePercentage: 0,
      tests: []
    });
    expect(prisma.testAttempt.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        testVersion: { test: { organizationId: "empty-organization" } }
      })
    }));
  });
});
