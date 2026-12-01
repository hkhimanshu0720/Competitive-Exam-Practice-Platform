import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AttemptStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { SaveAnswerDto } from "./dto/save-answer.dto";

@Injectable()
export class AttemptsService {
  constructor(private readonly prisma: PrismaService) {}

  async start(testId: string, organizationId: string, userId: string) {
    const test = await this.prisma.test.findFirst({ where: { id: testId, organizationId, status: "PUBLISHED" }, include: { versions: { where: { version: { equals: 1 } }, include: { sections: { orderBy: { position: "asc" }, include: { questions: { orderBy: { position: "asc" }, include: { } } } } } } } });
    const version = test?.versions[0];
    if (!test || !version || !version.publishedAt) throw new NotFoundException("Published test not found");
    const now = new Date();
    const attempt = await this.prisma.testAttempt.create({ data: { testVersionId: version.id, userId, expiresAt: new Date(now.getTime() + version.durationSecs * 1000) } });
    return this.getAttempt(attempt.id, userId);
  }

  async getAttempt(attemptId: string, userId: string) {
    const attempt = await this.prisma.testAttempt.findFirst({ where: { id: attemptId, userId }, include: { testVersion: { include: { test: true, sections: { orderBy: { position: "asc" }, include: { questions: { orderBy: { position: "asc" } } } } } }, answers: true } });
    if (!attempt) throw new NotFoundException("Attempt not found");
    if (attempt.status === AttemptStatus.IN_PROGRESS && attempt.expiresAt <= new Date()) return this.finalize(attempt.id, userId, true);
    const answerMap = new Map(attempt.answers.map(answer => [answer.testQuestionId, answer.response]));
    return { id: attempt.id, status: attempt.status, startedAt: attempt.startedAt, expiresAt: attempt.expiresAt, serverTime: new Date(), test: { title: attempt.testVersion.test.title, durationSecs: attempt.testVersion.durationSecs, sections: attempt.testVersion.sections.map(section => ({ id: section.id, title: section.title, questions: section.questions.map(q => ({ id: q.id, position: q.position, marks: q.marks, negativeMarks: q.negativeMarks, questionId: q.questionId, questionVersionId: q.questionVersionId })) })) }, answers: Object.fromEntries(answerMap) };
  }

  async save(attemptId: string, userId: string, dto: SaveAnswerDto) {
    const attempt = await this.prisma.testAttempt.findFirst({ where: { id: attemptId, userId }, select: { id: true, status: true, expiresAt: true, testVersionId: true } });
    if (!attempt) throw new NotFoundException("Attempt not found");
    if (attempt.status !== AttemptStatus.IN_PROGRESS) throw new ConflictException("This attempt is already closed");
    if (attempt.expiresAt <= new Date()) { await this.finalize(attemptId, userId, true); throw new ConflictException("The test time has expired"); }
    const question = await this.prisma.testQuestion.findFirst({ where: { id: dto.testQuestionId, section: { testVersionId: attempt.testVersionId } }, select: { id: true } });
    if (!question) throw new BadRequestException("Question does not belong to this attempt");
    return this.prisma.attemptAnswer.upsert({ where: { attemptId_testQuestionId: { attemptId, testQuestionId: dto.testQuestionId } }, create: { attemptId, testQuestionId: dto.testQuestionId, response: dto.response as Prisma.InputJsonValue | undefined }, update: { response: dto.response as Prisma.InputJsonValue | undefined, savedAt: new Date() }, select: { id: true, testQuestionId: true, savedAt: true } });
  }

  async submit(attemptId: string, userId: string) { return this.finalize(attemptId, userId, false); }

  private async finalize(attemptId: string, userId: string, expired: boolean) {
    return this.prisma.$transaction(async tx => {
      const attempt = await tx.testAttempt.findFirst({ where: { id: attemptId, userId }, include: { testVersion: { include: { sections: { include: { questions: true } } } }, answers: true } });
      if (!attempt) throw new NotFoundException("Attempt not found");
      if (attempt.status === AttemptStatus.EVALUATED || attempt.status === AttemptStatus.SUBMITTED || attempt.status === AttemptStatus.EXPIRED) return { id: attempt.id, status: attempt.status, score: attempt.score };
      if (attempt.expiresAt <= new Date()) expired = true;
      if (!expired && attempt.status !== AttemptStatus.IN_PROGRESS) throw new ConflictException("Attempt is not active");
      const answers = new Map(attempt.answers.map(a => [a.testQuestionId, a]));
      let score = new Prisma.Decimal(0);
      for (const section of attempt.testVersion.sections) for (const item of section.questions) {
        const answer = answers.get(item.id);
        const qv = await tx.questionVersion.findUnique({ where: { id: item.questionVersionId }, select: { answerKey: true } });
        const correct = !!answer && this.equalResponse(answer.response, qv?.answerKey);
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

  private equalResponse(response: Prisma.JsonValue | null, answerKey: Prisma.JsonValue | null | undefined): boolean {
    if (response === null || answerKey === null || answerKey === undefined) return false;
    const canonical = (value: unknown): string => {
      if (Array.isArray(value)) return "[" + value.map(canonical).sort().join(",") + "]";
      if (value && typeof value === "object") return "{" + Object.keys(value as object).sort().map(k => JSON.stringify(k) + ":" + canonical((value as Record<string, unknown>)[k])).join(",") + "}";
      return JSON.stringify(value);
    };
    return canonical(response) === canonical(answerKey);
  }
}
