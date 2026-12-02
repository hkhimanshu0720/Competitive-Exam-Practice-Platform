import { Injectable } from "@nestjs/common";
import { ExamCategory } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class ExamsService {
  constructor(private readonly prisma: PrismaService) {}

  categories() {
    return Object.values(ExamCategory).map((key) => ({ key, label: key.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()) }));
  }

  listExams() {
    return this.prisma.exam.findMany({ where: { isActive: true }, orderBy: [{ category: "asc" }, { name: "asc" }], select: { id: true, category: true, name: true, slug: true, description: true } });
  }

  getExamSyllabus(examId: string) {
    return this.prisma.exam.findFirst({ where: { OR: [{ id: examId }, { slug: examId }], isActive: true }, select: { id: true, name: true, category: true, subjects: { orderBy: { name: "asc" }, select: { id: true, name: true, slug: true, chapters: { orderBy: { name: "asc" }, select: { id: true, name: true, slug: true, topics: { orderBy: { name: "asc" }, select: { id: true, name: true, slug: true } } } } } } } });
  }
}
