import { Controller, Get, Param } from "@nestjs/common";
import { ExamsService } from "./exams.service";

@Controller("exams")
export class ExamsController {
  constructor(private readonly exams: ExamsService) {}

  @Get("categories") categories() { return this.exams.categories(); }
  @Get() list() { return this.exams.listExams(); }
  @Get(":id/syllabus") syllabus(@Param("id") id: string) { return this.exams.getExamSyllabus(id); }
}
