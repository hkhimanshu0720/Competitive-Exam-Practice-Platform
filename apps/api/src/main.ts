import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module";
import { isTrustedMutationOrigin } from "./security/request-origin";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const allowedOrigins = config.get<string>("WEB_ORIGIN", "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.setGlobalPrefix("api/v1");
  app.enableCors({ origin: allowedOrigins, credentials: true });

  // Browsers attach Origin to cross-origin state-changing requests. Reject
  // untrusted origins before controllers can process cookie-authenticated actions.
  const allowedOriginSet = new Set(allowedOrigins);
  app.use((request: Request, response: Response, next: NextFunction) => {
    const origin = request.headers.origin;
    if (!isTrustedMutationOrigin(request.method, origin, Boolean(request.headers.cookie), allowedOriginSet)) {
      response.status(403).json({ statusCode: 403, message: "Untrusted or missing request origin" });
      return;
    }
    next();
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  await app.listen(config.get<number>("PORT", 4000));
}

void bootstrap();
