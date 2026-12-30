import { Queue, UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import type { RunningJobs } from './scheduled-jobs.js';

/** Work that will fail the same way every time: it is reported and not tried again. */
export class PermanentWorkError extends Error {}

export type WorkQueue<T> = RunningJobs & { add: (data: T) => Promise<void> };

/**
 * Work one process hands to itself so the request does not wait for it, with retries that survive a
 * restart (platform emails). Not for domain events, which go through the outbox (F04.8). The data
 * leaves Redis as soon as the work is done or given up.
 */
export function startWorkQueue<T extends object>(
  name: string,
  handle: (data: T) => Promise<void>,
  options: {
    connection: Redis;
    attempts: number;
    /** The wait before the second attempt; it doubles from there. */
    backoffMs: number;
    concurrency?: number;
    /** `final`: it will not be tried again. */
    onFailure?: (error: Error, final: boolean) => void;
  },
): WorkQueue<T> {
  const { connection, attempts, onFailure } = options;
  const queue = new Queue(`work.${name}`, { connection });
  const worker = new Worker<T>(
    `work.${name}`,
    async (job) => {
      try {
        await handle(job.data);
      } catch (error) {
        if (error instanceof PermanentWorkError) throw new UnrecoverableError(error.message);
        throw error;
      }
    },
    { connection, concurrency: options.concurrency ?? 5 },
  );
  queue.on('error', (error) => onFailure?.(error, false));
  worker.on('error', (error) => onFailure?.(error, false));
  worker.on('failed', (job, error) => {
    onFailure?.(error, error instanceof UnrecoverableError || (job?.attemptsMade ?? 0) >= attempts);
  });
  return {
    add: async (data) => {
      await queue.add(name, data, {
        attempts,
        backoff: { type: 'exponential', delay: options.backoffMs },
        removeOnComplete: true,
        removeOnFail: true,
      });
    },
    stop: async () => {
      await worker.close();
      await queue.close();
    },
  };
}
