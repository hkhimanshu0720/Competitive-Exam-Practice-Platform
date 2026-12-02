import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./auth/auth.module";
import { ExamsModule } from "./exams/exams.module";
import { HealthModule } from "./health/health.module";
import { OrganizationsModule } from "./organizations/organizations.module";
import { QuestionsModule } from "./questions/questions.module";
import { TestsModule } from "./tests/tests.module";
import { AttemptsModule } from "./tests/attempts.module";
import { ResultsModule } from "./tests/results.module";
import { PrismaModule } from "./database/prisma.module";
import { environmentSchema } from "./config/environment";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: environmentSchema, validationOptions: { abortEarly: false, allowUnknown: true } }),
    PrismaModule, AuthModule, OrganizationsModule, ExamsModule, QuestionsModule, TestsModule, AttemptsModule, ResultsModule, HealthModule,
  ],
})
export class AppModule {}
