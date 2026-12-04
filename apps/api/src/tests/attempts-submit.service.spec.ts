import { AttemptStatus } from "@prisma/client";
import { AttemptsService } from "./attempts.service";

describe("AttemptsService.submit", () => {
  it("treats repeated submission of an already evaluated attempt as idempotent", async () => {
    const score = { toString: () => "12.5" };
    const tx = {
      $queryRaw: jest.fn(),
      testAttempt: {
        findFirst: jest.fn().mockResolvedValue({
          id: "attempt-1",
          status: AttemptStatus.EVALUATED,
          score
        }),
        updateMany: jest.fn()
      },
      questionVersion: { findMany: jest.fn() },
      attemptAnswer: { update: jest.fn() }
    };
    const prisma = {
      testAttempt: { findFirst: jest.fn().mockResolvedValue({ id: "attempt-1", assignment: null }) },
      $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) => callback(tx))
    };
    (prisma as any).withUserContext = async (_userId: string, work: (db: any) => Promise<unknown>) => work(prisma);
    (tx as any).$queryRaw = jest.fn().mockResolvedValue([]);
    const service = new AttemptsService(prisma as any);

    const result = await service.submit("attempt-1", "student-1");

    expect(result.id).toBe("attempt-1");
    expect(result.status).toBe(AttemptStatus.EVALUATED);
    expect(result.score).toBe(score);
    expect(tx.testAttempt.updateMany).not.toHaveBeenCalled();
    expect(tx.questionVersion.findMany).not.toHaveBeenCalled();
    expect(tx.attemptAnswer.update).not.toHaveBeenCalled();
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(prisma.testAttempt.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", userId: "student-1" }
    }));
    expect(tx.testAttempt.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", userId: "student-1" }
    }));
  });

  it("does not disclose or finalize an attempt owned by another student", async () => {
    const tx = {
      $queryRaw: jest.fn(),
      testAttempt: { findFirst: jest.fn().mockResolvedValue(null) }
    };
    const prisma = {
      testAttempt: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) => callback(tx))
    };
    (prisma as any).withUserContext = async (_userId: string, work: (db: any) => Promise<unknown>) => work(prisma);
    const service = new AttemptsService(prisma as any);

    await expect(service.submit("attempt-1", "different-student")).rejects.toThrow("Attempt not found");
    expect(prisma.testAttempt.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", userId: "different-student" }
    }));
  });
});
