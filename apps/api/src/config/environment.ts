import * as Joi from "joi";

export const environmentSchema = Joi.object({
  NODE_ENV: Joi.string().valid("development", "test", "production").default("development"),
  PORT: Joi.number().port().default(4000),
  WEB_ORIGIN: Joi.string().default("http://localhost:3000"),
  DATABASE_URL: Joi.string().uri({ scheme: ["postgres", "postgresql"] }).required(),
  REDIS_URL: Joi.string().uri({ scheme: ["redis", "rediss"] }).default("redis://localhost:6379"),
  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
});
