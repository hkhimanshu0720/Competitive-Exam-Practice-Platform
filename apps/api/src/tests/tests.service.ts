import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, TestStatus } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { CreateTestDto } from "./dto/create-test.dto";

@Injectable()
export class TestsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(organizationId: string, userId: string, dto: CreateTestDto) {
    this.validatePositions(dto.sections.map(s => s.position), "section");
    for (const section of dto.sections) this.validatePositions(section.questions.map(q => q.position), "question");
    const ids = [...new Set(dto.sections.flatMap(s => s.questions.map(q => q.questionId)))];
    const questions = await this.prisma.question.findMany({
      where: { id: { in: ids }, status: "APPROVED", OR: [{ ownerType: "PLATFORM" }, { ownerType: "ORGANIZATION", organizationId }] },
      select: { id: true, currentVersion: true, versions: { orderBy: { version: "desc" }, take: 1, select: { id: true, marks: true, negativeMarks: true } } },
    });
    if (questions.length !== ids.length) throw new BadRequestException("Every question must be approved and available to this organization");
    const byId = new Map(questions.map(q => [q.id, q]));
    let total = new Prisma.Decimal(0);
    for (const section of dto.sections) for (const item of section.questions) {
      const qv = byId.get(item.questionId)?.versions[0];
      if (!qv) throw new BadRequestException("Question version is missing");
      total = total.add(item.marks ?? qv.marks);
    }
    return this.prisma.test.create({
      data: {
        organizationId, createdById: userId, title: dto.title.trim(), description: dto.description,
        versions: { create: { version: 1, durationSecs: dto.durationSecs, totalMarks: total,
          sections: { create: dto.sections.map(section => ({
            title: section.title, position: section.position, durationSecs: section.durationSecs,
            questions: { create: section.questions.map(item => {
              const qv = byId.get(item.questionId)!.versions[0]!;
              return { questionId: item.questionId, questionVersionId: qv.id, position: item.position, marks: item.marks ?? qv.marks, negativeMarks: item.negativeMarks ?? qv.negativeMarks };
            }) },
          })) },
        } },
      },
      select: { id: true, title: true, status: true, currentVersion: true, createdAt: true },
    });
  }

  async publish(testId: string, organizationId: string) {
    const test = await this.prisma.test.findFirst({ where: { id: testId, organizationId, status: TestStatus.DRAFT }, include: { versions: { orderBy: { version: "desc" }, take: 1, include: { sections: { include: { questions: true } } } } } });
    if (!test) throw new NotFoundException("Draft test not found");
    const version = test.versions[0];
    if (!version || !version.sections.length || version.sections.some(section => !section.questions.length)) throw new BadRequestException("A test must contain at least one non-empty section");
    const publishedAt = new Date();
    await this.prisma.$transaction([
      this.prisma.testVersion.update({ where: { id: version.id }, data: { publishedAt } }),
      this.prisma.test.update({ where: { id: test.id }, data: { status: TestStatus.PUBLISHED, currentVersion: version.version } }),
    ]);
    return { id: test.id, status: TestStatus.PUBLISHED, version: version.version, publishedAt };
  }

  listPublishedForStudents(organizationId: string) {
    return this.prisma.test.findMany({ where: { organizationId, status: TestStatus.PUBLISHED }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, description: true, versions: { where: { version: { equals: 1 }, publishedAt: { not: null } }, select: { id: true, version: true, durationSecs: true, totalMarks: true, publishedAt: true, sections: { select: { id: true, title: true, _count: { select: { questions: true } } }, orderBy: { position: "asc" } } } } } });
  }

  list(organizationId: string) {
    return this.prisma.test.findMany({ where: { organizationId }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, description: true, status: true, currentVersion: true, createdAt: true, updatedAt: true } });
  }

  private validatePositions(positions: number[], label: string) {
    if (new Set(positions).size !== positions.length) throw new BadRequestException(label + " positions must be unique");
  }
}
