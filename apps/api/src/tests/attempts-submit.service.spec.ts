import { AttemptStatus } from "@prisma/client";
import { AttemptsService } from "./attempts.service";

describe("AttemptsService.submit", () => {
  it("treats repeated submission of an already evaluated attempt as idempotent", async () => {
    const tx = {
      $queryRaw: jest.fn(),
      testAttempt: {
        findFirst: jest.fn().mockResolvedValue({
          id: "attempt-1",
          status: AttemptStatus.EVALUATED,
          score: { toString: () => "12.5" }
        }),
        updateMany: jest.fn()
      },
      questionVersion: { findMany: jest.fn() },
      attemptAnswer: { update: jest.fn() }
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) => callback(tx))
    };
    const service = new AttemptsService(prisma as any);

    const result = await service.submit("attempt-1", "student-1");

    expect(result).toEqual({ id: "attempt-1", status: AttemptStatus.EVALUATED, score: tx.testAttempt.findFirst.mock.results[0].value.score });
    expect(tx.testAttempt.updateMany).not.toHaveBeenCalled();
    expect(tx.questionVersion.findMany).not.toHaveBeenCalled();
    expect(tx.attemptAnswer.update).not.toHaveBeenCalled();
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
      $transaction: jest.fn(async (callback: (client: typeof tx) => unknown) => callback(tx))
    };
    const service = new AttemptsService(prisma as any);

    await expect(service.submit("attempt-1", "different-student")).rejects.toThrow("Attempt not found");
    expect(tx.testAttempt.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "attempt-1", userId: "different-student" }
    }));
  });
});
