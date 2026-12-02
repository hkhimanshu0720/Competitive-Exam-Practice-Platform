import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { OrganizationsModule } from "../organizations/organizations.module";
import { AttemptsController } from "./attempts.controller";
import { AttemptsService } from "./attempts.service";
@Module({ imports: [AuthModule, OrganizationsModule], controllers: [AttemptsController], providers: [AttemptsService] })
export class AttemptsModule {}
