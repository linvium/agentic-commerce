import { z } from 'zod';

const WorkerEnv = z.object({
  DATABASE_URL_APP: z.string().min(1),
  // The relay, the partition job and the purge cross environments (06 TN-07).
  DATABASE_URL_PLATFORM: z.string().min(1),
  REDIS_URL: z.string().min(1),
  // Opens the webhook secrets the API stored; the same value as there.
  WEBHOOK_SECRET_KEY: z.string().min(32).optional(),
  NODE_ENV: z.string().default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type WorkerConfig = {
  databaseUrlApp: string;
  databaseUrlPlatform: string;
  redisUrl: string;
  logLevel: z.infer<typeof WorkerEnv>['LOG_LEVEL'];
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const parsed = WorkerEnv.parse(env);
  if (parsed.NODE_ENV === 'production' && parsed.WEBHOOK_SECRET_KEY === undefined) {
    throw new Error('WEBHOOK_SECRET_KEY is required in production (32+ characters).');
  }
  return {
    databaseUrlApp: parsed.DATABASE_URL_APP,
    databaseUrlPlatform: parsed.DATABASE_URL_PLATFORM,
    redisUrl: parsed.REDIS_URL,
    logLevel: parsed.LOG_LEVEL,
  };
}
