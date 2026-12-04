import { Injectable, NotFoundException } from "@nestjs/common";
import { AttemptStatus } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class ResultsService {
  constructor(private readonly prisma: PrismaService) {}

  async result(attemptId: string, userId: string) {
    const scope = await this.prisma.withUserContext(userId, tx => tx.testAttempt.findFirst({
      where: { id: attemptId, userId, status: { in: [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED] } },
      select: { id: true, assignment: { select: { organizationId: true } } },
    }));
    if (!scope) throw new NotFoundException("Evaluated result not found");
    const organizationId = scope.assignment?.organizationId;
    if (!organizationId) return this.prisma.withUserContext(userId, tx => this.resultData(tx, attemptId, userId));
    return this.prisma.withUserContext(userId, tx =>
      this.resultData(tx, attemptId, userId),
      organizationId,
    );
  }

  private async resultData(db: any, attemptId: string, userId: string) {
    const attempt = await db.testAttempt.findFirst({
      where: { id: attemptId, userId, status: { in: [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED] } },
      include: { testVersion: { include: { test: true, sections: { orderBy: { position: "asc" }, include: { questions: { orderBy: { position: "asc" } } } } } }, answers: true },
    });
    if (!attempt) throw new NotFoundException("Evaluated result not found");
    const answers = new Map(attempt.answers.map((a: any) => [a.testQuestionId, a]));
    const sections = attempt.testVersion.sections.map((section: any) => {
      let sectionScore = 0, correct = 0, incorrect = 0, unanswered = 0;
      const questions = section.questions.map((q: any) => {
        const answer: any = answers.get(q.id);
        const marks = Number(q.marks);
        const awarded = Number(answer?.awardedMarks ?? 0);
        sectionScore += awarded;
        if (!answer) unanswered++;
        else if (answer.isCorrect) correct++;
        else incorrect++;
        return { testQuestionId: q.id, position: q.position, marks, negativeMarks: Number(q.negativeMarks), response: answer?.response ?? null, isCorrect: answer?.isCorrect ?? null, awardedMarks: awarded };
      });
      return { id: section.id, title: section.title, score: sectionScore, correct, incorrect, unanswered, questions };
    });
    const totalQuestions = sections.reduce((n: number, s: any) => n + s.questions.length, 0);
    const correct = sections.reduce((n: number, s: any) => n + s.correct, 0);
    const incorrect = sections.reduce((n: number, s: any) => n + s.incorrect, 0);
    const unanswered = sections.reduce((n: number, s: any) => n + s.unanswered, 0);
    return { attemptId: attempt.id, testTitle: attempt.testVersion.test.title, status: attempt.status, startedAt: attempt.startedAt, submittedAt: attempt.submittedAt, timeTakenSecs: attempt.submittedAt ? Math.max(0, Math.floor((attempt.submittedAt.getTime() - attempt.startedAt.getTime()) / 1000)) : null, score: Number(attempt.score ?? 0), totalMarks: Number(attempt.testVersion.totalMarks), percentage: Number(attempt.testVersion.totalMarks) > 0 ? Number(((Number(attempt.score ?? 0) / Number(attempt.testVersion.totalMarks)) * 100).toFixed(2)) : 0, correct, incorrect, unanswered, totalQuestions, sections };
  }

  private async studentAttemptData(userId: string) {
    const scopes = await this.prisma.withUserContext(userId, tx => tx.testAttempt.findMany({
      where: { userId, status: { in: [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED, AttemptStatus.IN_PROGRESS] } },
      select: { id: true, status: true, assignment: { select: { organizationId: true } } },
    }));
    const groups = new Map<string, string[]>();
    const standaloneIds: string[] = [];
    for (const scope of scopes) {
      const organizationId = scope.assignment?.organizationId;
      if (!organizationId) standaloneIds.push(scope.id);
      else groups.set(organizationId, [...(groups.get(organizationId) ?? []), scope.id]);
    }
    const readGroup = async (ids: string[], organizationId?: string) => {
      if (!ids.length) return [];
      const read = (db: any) => db.testAttempt.findMany({
        where: { id: { in: ids }, userId },
        include: { testVersion: { include: { test: true } } },
      });
      return this.prisma.withUserContext(userId, read, organizationId);
    };
    const batches = await Promise.all([
      readGroup(standaloneIds),
      ...[...groups.entries()].map(([organizationId, ids]) => readGroup(ids, organizationId)),
    ]);
    const attempts: any[] = batches.flat() as any[];
    attempts.sort((left: any, right: any) =>
      (right.submittedAt?.getTime?.() ?? right.startedAt.getTime()) -
      (left.submittedAt?.getTime?.() ?? left.startedAt.getTime()),
    );
    return attempts;
  }

  async history(userId: string, limit = 20) {
    const attempts = (await this.studentAttemptData(userId))
      .filter((attempt: any) => [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED].includes(attempt.status))
      .slice(0, Math.min(Math.max(limit, 1), 50));
    return attempts.map((a: any) => ({
      attemptId: a.id, testTitle: a.testVersion.test.title, status: a.status,
      score: Number(a.score ?? 0), totalMarks: Number(a.testVersion.totalMarks),
      percentage: Number(a.testVersion.totalMarks) > 0 ? Number(((Number(a.score ?? 0) / Number(a.testVersion.totalMarks)) * 100).toFixed(2)) : 0,
      submittedAt: a.submittedAt,
    }));
  }

  async studentDashboard(userId: string) {
    const attempts = await this.studentAttemptData(userId);
    const completed = attempts.filter((a: any) => [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED].includes(a.status));
    const active = attempts.filter((a: any) => a.status === AttemptStatus.IN_PROGRESS).length;
    const scored = completed.filter((a: any) => a.score !== null);
    const average = scored.length ? scored.reduce((sum: number, a: any) => sum + Number(a.score ?? 0) / Math.max(Number(a.testVersion.totalMarks), 1) * 100, 0) / scored.length : 0;
    const recent = completed.slice(0, 5).map((a: any) => ({
      attemptId: a.id, testTitle: a.testVersion.test.title, status: a.status,
      score: Number(a.score ?? 0), totalMarks: Number(a.testVersion.totalMarks),
      percentage: Number(a.testVersion.totalMarks) > 0 ? Number(((Number(a.score ?? 0) / Number(a.testVersion.totalMarks)) * 100).toFixed(2)) : 0,
      submittedAt: a.submittedAt,
    }));
    return { completedTests: completed.length, activeAttempts: active, averagePercentage: Number(average.toFixed(2)), recentResults: recent };
  }

  async organizationOverview(organizationId: string) {
    return this.prisma.withOrganizationContext(organizationId, async tx => {
      const attempts = await tx.testAttempt.findMany({
        where: { testVersion: { test: { organizationId } }, status: { in: [AttemptStatus.EVALUATED, AttemptStatus.EXPIRED, AttemptStatus.SUBMITTED] } },
        include: { testVersion: { include: { test: true } } },
      });
      const scores = attempts.filter(a => a.score !== null);
      const average = scores.length ? scores.reduce((sum, a) => sum + Number(a.score ?? 0) / Math.max(Number(a.testVersion.totalMarks), 1) * 100, 0) / scores.length : 0;
      const byTest = new Map<string, { testTitle: string; attempts: number; averagePercentage: number; total: number }>();
      for (const attempt of scores) {
        const key = attempt.testVersion.testId;
        const entry = byTest.get(key) ?? { testTitle: attempt.testVersion.test.title, attempts: 0, averagePercentage: 0, total: 0 };
        entry.attempts++;
        entry.total += Number(attempt.score ?? 0) / Math.max(Number(attempt.testVersion.totalMarks), 1) * 100;
        entry.averagePercentage = Number((entry.total / entry.attempts).toFixed(2));
        byTest.set(key, entry);
      }
      return { totalAttempts: attempts.length, evaluatedAttempts: scores.length, averagePercentage: Number(average.toFixed(2)), tests: [...byTest.values()] };
    });
  }
}
