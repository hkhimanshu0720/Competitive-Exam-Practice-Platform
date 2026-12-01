import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { OrganizationsModule } from "../organizations/organizations.module";
import { ResultsController } from "./results.controller";
import { ResultsService } from "./results.service";
@Module({ imports: [AuthModule, OrganizationsModule], controllers: [ResultsController], providers: [ResultsService] })
export class ResultsModule {}
