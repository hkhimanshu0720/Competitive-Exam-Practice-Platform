import { NotFoundException } from "@nestjs/common";
import { AttemptStatus } from "@prisma/client";
import { ResultsService } from "./results.service";

describe("ResultsService", () => {
  it("returns a result only for the owning student after evaluation", async () => {
    const submittedAt = new Date("2026-12-03T10:30:00.000Z");
    const prisma: any = {
      testAttempt: {
        findFirst: jest.fn().mockResolvedValueOnce({ id: "attempt-1", assignment: null }).mockResolvedValueOnce({
          id: "attempt-1",
          userId: "student-1",
          status: AttemptStatus.EVALUATED,
          startedAt: new Date("2026-12-03T10:00:00.000Z"),
          submittedAt,
          score: 4,
          testVersion: {
            test: { title: "Physics Mock" },
            totalMarks: 4,
            sections: [{
              id: "section-1",
              title: "Mechanics",
              questions: [{ id: "test-question-1", position: 1, marks: 4, negativeMarks: 1 }]
            }]
          },
          answers: [{
            testQuestionId: "test-question-1",
            response: { correctOptionIds: ["A"] },
            isCorrect: true,
            awardedMarks: 4,
            answerKey: { correctOptionIds: ["A"] },
            explanation: "Private explanation"
          }]
        })
      }
    };
    prisma.withUserContext = jest.fn(async (_userId: string, work: (db: any) => Promise<unknown>) => work(prisma));
    const service = new ResultsService(prisma as any);

    const result = await service.result("attempt-1", "student-1");

    expect(prisma.testAttempt.findFirst).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: { id: "attempt-1", userId: "student-1", status: { in: [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED] } },
      select: { id: true, assignment: { select: { organizationId: true } } }
    }));
    expect(prisma.testAttempt.findFirst).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: { id: "attempt-1", userId: "student-1", status: { in: [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED] } }
    }));
    expect(result.percentage).toBe(100);
    expect(result.correct).toBe(1);
    expect(result.sections[0].questions[0]).not.toHaveProperty("answerKey");
    expect(result.sections[0].questions[0]).not.toHaveProperty("explanation");
    expect(JSON.stringify(result)).not.toContain("Private explanation");
  });

  it("does not release results for an in-progress or non-owned attempt", async () => {
    const prisma: any = { testAttempt: { findFirst: jest.fn().mockResolvedValue(null) } };
    prisma.withUserContext = jest.fn(async (_userId: string, work: (db: any) => Promise<unknown>) => work(prisma));
    const service = new ResultsService(prisma as any);

    await expect(service.result("attempt-1", "different-student")).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.testAttempt.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: "attempt-1",
        userId: "different-student",
        status: { in: [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED] }
      })
    }));
  });

  it("loads history through each attempt's verified tenant context", async () => {
    const tenantAttempts = [{
      id: "tenant-attempt", status: AttemptStatus.EVALUATED, score: 8, submittedAt: new Date("2026-12-03T12:00:00Z"),
      testVersion: { totalMarks: 10, test: { title: "Institute Mock" } },
    }];
    const standaloneAttempts = [{
      id: "practice-attempt", status: AttemptStatus.SUBMITTED, score: 6, submittedAt: new Date("2026-12-03T11:00:00Z"),
      testVersion: { totalMarks: 10, test: { title: "Practice Mock" } },
    }];
    const tx = { testAttempt: { findMany: jest.fn().mockResolvedValue(tenantAttempts) } };
    const prisma: any = {
      testAttempt: { findMany: jest.fn()
        .mockResolvedValueOnce([
          { id: "tenant-attempt", status: AttemptStatus.EVALUATED, assignment: { organizationId: "org-1" } },
          { id: "practice-attempt", status: AttemptStatus.SUBMITTED, assignment: null },
        ])
        .mockResolvedValueOnce(standaloneAttempts) },
      withOrganizationContext: jest.fn(async (_org: string, work: (db: typeof tx) => Promise<unknown>) => work(tx)),
    };
    prisma.withUserContext = jest.fn(async (_userId: string, work: (db: any) => Promise<unknown>, organizationId?: string) => work(organizationId ? tx : prisma));
    const service = new ResultsService(prisma as any);

    const history = await service.history("student-1");

    expect(prisma.withUserContext).toHaveBeenCalledWith("student-1", expect.any(Function), "org-1");
    expect(tx.testAttempt.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ["tenant-attempt"] }, userId: "student-1" } }));
    expect(prisma.testAttempt.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: { id: { in: ["practice-attempt"] }, userId: "student-1" } }));
    expect(history.map((item: any) => item.testTitle)).toEqual(["Institute Mock", "Practice Mock"]);
  });

  it("builds the student dashboard from tenant-scoped and standalone attempts", async () => {
    const tenantAttempts = [{
      id: "tenant-attempt", status: AttemptStatus.EVALUATED, score: 8, startedAt: new Date("2026-12-03T10:00:00Z"), submittedAt: new Date("2026-12-03T10:10:00Z"),
      testVersion: { totalMarks: 10, test: { title: "Institute Mock" } },
    }];
    const tx = { testAttempt: { findMany: jest.fn().mockResolvedValue(tenantAttempts) } };
    const prisma: any = {
      testAttempt: { findMany: jest.fn()
        .mockResolvedValueOnce([{ id: "tenant-attempt", status: AttemptStatus.EVALUATED, assignment: { organizationId: "org-1" } }]) },
      withOrganizationContext: jest.fn(async (_org: string, work: (db: typeof tx) => Promise<unknown>) => work(tx)),
    };
    prisma.withUserContext = jest.fn(async (_userId: string, work: (db: any) => Promise<unknown>, organizationId?: string) => work(organizationId ? tx : prisma));
    const service = new ResultsService(prisma as any);

    const dashboard = await service.studentDashboard("student-1");

    expect(dashboard).toEqual(expect.objectContaining({ completedTests: 1, activeAttempts: 0, averagePercentage: 80 }));
    expect(dashboard.recentResults[0].testTitle).toBe("Institute Mock");
    expect(prisma.withUserContext).toHaveBeenCalledWith("student-1", expect.any(Function), "org-1");
  });


  it("loads an institute result only inside the organization derived from its persisted assignment", async () => {
    const tenantTx: any = {
      testAttempt: {
        findFirst: jest.fn().mockResolvedValue({
          id: "attempt-tenant",
          status: AttemptStatus.EVALUATED,
          startedAt: new Date("2026-12-03T10:00:00Z"),
          submittedAt: new Date("2026-12-03T10:15:00Z"),
          score: 5,
          testVersion: {
            test: { title: "Institute Test" },
            totalMarks: 5,
            sections: [],
          },
          answers: [],
        }),
      },
    };
    const userTx: any = {
      testAttempt: {
        findFirst: jest.fn().mockResolvedValue({
          id: "attempt-tenant",
          assignment: { organizationId: "org-trusted" },
        }),
      },
    };
    const prisma: any = {
      withUserContext: jest.fn(async (_userId: string, work: (db: any) => Promise<unknown>, organizationId?: string) =>
        work(organizationId ? tenantTx : userTx)),
    };
    const service = new ResultsService(prisma);

    const result = await service.result("attempt-tenant", "student-1");

    expect(prisma.withUserContext).toHaveBeenNthCalledWith(1, "student-1", expect.any(Function));
    expect(prisma.withUserContext).toHaveBeenNthCalledWith(2, "student-1", expect.any(Function), "org-trusted");
    expect(userTx.testAttempt.findFirst).toHaveBeenCalledTimes(1);
    expect(tenantTx.testAttempt.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: "attempt-tenant", userId: "student-1" }),
    }));
    expect(result.testTitle).toBe("Institute Test");
  });

});
