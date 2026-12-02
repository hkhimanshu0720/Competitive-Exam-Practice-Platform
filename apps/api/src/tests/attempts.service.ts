import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { AttemptStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { SaveAnswerDto } from "./dto/save-answer.dto";

@Injectable()
export class AttemptsService {
  constructor(private readonly prisma: PrismaService) {}

  async start(testId: string, organizationId: string, userId: string) {
    const test = await this.prisma.test.findFirst({ where: { id: testId, organizationId, status: "PUBLISHED" }, include: { versions: { where: { version: 1 }, include: { sections: { orderBy: { position: "asc" }, include: { questions: { orderBy: { position: "asc" } } } } } } } });
    const version = test?.versions[0];
    if (!test || !version || !version.publishedAt) throw new NotFoundException("Published test not found");
    const now = new Date();
    const attempt = await this.prisma.testAttempt.create({ data: { testVersionId: version.id, userId, expiresAt: new Date(now.getTime() + version.durationSecs * 1000) } });
    return this.getAttempt(attempt.id, userId);
  }


  async startAssigned(assignmentId: string, organizationId: string, userId: string) {
    const now = new Date();
    const assignment = await this.prisma.testAssignment.findFirst({
      where: { id: assignmentId, organizationId, recipients: { some: { userId } },
        AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
      include: { testVersion: { include: { test: true } }, _count: { select: { attempts: { where: { userId } } } } },
    });
    if (!assignment) throw new NotFoundException("Active test assignment not found");
    if (assignment._count.attempts >= assignment.maxAttempts) throw new ConflictException("Maximum attempts reached for this assignment");
    const version = assignment.testVersion;
    const attempt = await this.prisma.testAttempt.create({ data: { assignmentId, testVersionId: version.id, userId, expiresAt: new Date(now.getTime() + version.durationSecs * 1000) } });
    return this.getAttempt(attempt.id, userId);
  }

  async getAttempt(attemptId: string, userId: string) {
    const attempt = await this.prisma.testAttempt.findFirst({ where: { id: attemptId, userId }, include: { testVersion: { include: { test: true, sections: { orderBy: { position: "asc" }, include: { questions: { orderBy: { position: "asc" } } } } } }, answers: true } });
    if (!attempt) throw new NotFoundException("Attempt not found");
    if (attempt.status === AttemptStatus.IN_PROGRESS && attempt.expiresAt <= new Date()) return this.finalize(attempt.id, userId, true);
    const questionVersionIds = attempt.testVersion.sections.flatMap(section => section.questions.map(q => q.questionVersionId));
    const [versions, questionTypes] = await Promise.all([
      this.prisma.questionVersion.findMany({ where: { id: { in: questionVersionIds } }, select: { id: true, stem: true, options: true } }),
      this.prisma.question.findMany({ where: { id: { in: attempt.testVersion.sections.flatMap(section => section.questions.map(q => q.questionId)) } }, select: { id: true, type: true } }),
    ]);
    const typeMap = new Map(questionTypes.map(q => [q.id, q.type]));
    const versionMap = new Map(versions.map(v => [v.id, v]));
    const answerMap = new Map(attempt.answers.map(answer => [answer.testQuestionId, answer.response]));
    return {
      id: attempt.id, status: attempt.status, startedAt: attempt.startedAt, expiresAt: attempt.expiresAt, submittedAt: attempt.submittedAt, evaluatedAt: attempt.evaluatedAt, score: attempt.score, serverTime: new Date(),
      test: { title: attempt.testVersion.test.title, durationSecs: attempt.testVersion.durationSecs,
        sections: attempt.testVersion.sections.map(section => ({ id: section.id, title: section.title, questions: section.questions.map(q => {
          const content = versionMap.get(q.questionVersionId);
          return { id: q.id, questionType: typeMap.get(q.questionId) ?? "MCQ_SINGLE", position: q.position, marks: q.marks, negativeMarks: q.negativeMarks, stem: content?.stem ?? null, options: content?.options ?? null };
        }) })) },
      answers: Object.fromEntries(answerMap),
    };
  }

  async save(attemptId: string, userId: string, dto: SaveAnswerDto) {
    const attempt = await this.prisma.testAttempt.findFirst({ where: { id: attemptId, userId }, select: { id: true, status: true, expiresAt: true, testVersionId: true } });
    if (!attempt) throw new NotFoundException("Attempt not found");
    if (attempt.status !== AttemptStatus.IN_PROGRESS) throw new ConflictException("This attempt is already closed");
    if (attempt.expiresAt <= new Date()) { await this.finalize(attemptId, userId, true); throw new ConflictException("The test time has expired"); }
    const question = await this.prisma.testQuestion.findFirst({ where: { id: dto.testQuestionId, section: { testVersionId: attempt.testVersionId } }, select: { id: true } });
    if (!question) throw new BadRequestException("Question does not belong to this attempt");
    return this.prisma.attemptAnswer.upsert({
      where: { attemptId_testQuestionId: { attemptId, testQuestionId: dto.testQuestionId } },
      create: { attemptId, testQuestionId: dto.testQuestionId, response: dto.response as Prisma.InputJsonValue | undefined },
      update: { response: dto.response as Prisma.InputJsonValue | undefined, savedAt: new Date() },
      select: { id: true, testQuestionId: true, savedAt: true },
    });
  }

  async submit(attemptId: string, userId: string) { return this.finalize(attemptId, userId, false); }

  private async finalize(attemptId: string, userId: string, expired: boolean) {
    return this.prisma.$transaction(async tx => {
      const attempt = await tx.testAttempt.findFirst({ where: { id: attemptId, userId }, include: { testVersion: { include: { sections: { include: { questions: true } } } }, answers: true } });
      if (!attempt) throw new NotFoundException("Attempt not found");
      if (attempt.status !== AttemptStatus.IN_PROGRESS) return { id: attempt.id, status: attempt.status, score: attempt.score };
      if (attempt.expiresAt <= new Date()) expired = true;
      const answers = new Map(attempt.answers.map(a => [a.testQuestionId, a]));
      const questionVersionIds = [...new Set(attempt.testVersion.sections.flatMap(section => section.questions.map(q => q.questionVersionId)))];
      const versions = await tx.questionVersion.findMany({ where: { id: { in: questionVersionIds } }, select: { id: true, answerKey: true } });
      const answerKeys = new Map(versions.map(v => [v.id, v.answerKey]));
      let score = new Prisma.Decimal(0);
      for (const section of attempt.testVersion.sections) for (const item of section.questions) {
        const answer = answers.get(item.id);
        const correct = !!answer && this.equalResponse(answer.response, answerKeys.get(item.questionVersionId) ?? null);
        const awarded = correct ? item.marks : answer ? item.negativeMarks.negated() : new Prisma.Decimal(0);
        score = score.add(awarded);
        if (answer) await tx.attemptAnswer.update({ where: { id: answer.id }, data: { isCorrect: correct, awardedMarks: awarded } });
      }
      const status = expired ? AttemptStatus.EXPIRED : AttemptStatus.EVALUATED;
      const result = await tx.testAttempt.updateMany({ where: { id: attempt.id, status: AttemptStatus.IN_PROGRESS }, data: { status, submittedAt: new Date(), evaluatedAt: new Date(), score } });
      if (result.count !== 1) throw new ConflictException("Attempt was submitted concurrently");
      return { id: attempt.id, status, score };
    });
  }

  private equalResponse(response: Prisma.JsonValue | null, answerKey: Prisma.JsonValue | null): boolean {
    if (response === null || answerKey === null) return false;
    const canonical = (value: unknown): string => {
      if (Array.isArray(value)) return "[" + value.map(canonical).sort().join(",") + "]";
      if (value && typeof value === "object") return "{" + Object.keys(value as object).sort().map(k => JSON.stringify(k) + ":" + canonical((value as Record<string, unknown>)[k])).join(",") + "}";
      return JSON.stringify(value);
    };
    return canonical(response) === canonical(answerKey);
  }
}
