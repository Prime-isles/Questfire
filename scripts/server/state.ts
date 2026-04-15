import { neon } from '@neondatabase/serverless';
import type { Quest } from '../../src/lib/quest-arena.js';
import { findJobBySubmissionId as findFileJobBySubmissionId, readJobs as readFileJobs, upsertJob as upsertFileJob, writeJobs as writeFileJobs, type HybridVerificationJob } from '../lib/job-store.js';
import {
  findPaymentIntentById as findFilePaymentIntentById,
  readPaymentIntents as readFilePaymentIntents,
  upsertPaymentIntent as upsertFilePaymentIntent,
  type PaymentIntentRecord,
} from '../lib/intent-store.js';
import { readPublishedQuests as readFilePublishedQuests, updatePublishedQuest as updateFilePublishedQuest, upsertPublishedQuest as upsertFilePublishedQuest } from '../lib/quest-store.js';

const databaseUrl = process.env.DATABASE_URL ?? process.env.QUESTFIRE_DATABASE_URL ?? '';
const sql = databaseUrl ? neon(databaseUrl) : null;
let initPromise: Promise<void> | null = null;

type PayloadRow<T> = {
  payload: T;
};

async function readPayloadRows<T>(query: Promise<unknown>) {
  const rows = await query;
  return rows as PayloadRow<T>[];
}

async function ensureTables() {
  if (!sql) {
    return;
  }

  if (!initPromise) {
    initPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS questfire_published_quests (
          quest_id TEXT PRIMARY KEY,
          payload JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS questfire_verification_jobs (
          submission_id TEXT PRIMARY KEY,
          job_id TEXT NOT NULL UNIQUE,
          quest_id TEXT NOT NULL,
          status TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          payload JSONB NOT NULL
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS questfire_verification_jobs_status_updated_idx
        ON questfire_verification_jobs (status, updated_at)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS questfire_payment_intents (
          intent_id TEXT PRIMARY KEY,
          intent_type TEXT NOT NULL,
          status TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          payload JSONB NOT NULL
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS questfire_payment_intents_status_updated_idx
        ON questfire_payment_intents (status, updated_at)
      `;
    })();
  }

  await initPromise;
}

export function isDatabaseBacked() {
  return Boolean(sql);
}

export async function readPublishedQuests() {
  if (!sql) {
    return readFilePublishedQuests();
  }

  await ensureTables();
  const rows = await readPayloadRows<Quest>(sql`
    SELECT payload
    FROM questfire_published_quests
    ORDER BY updated_at DESC
  `);
  return rows.map((row) => row.payload);
}

export async function upsertPublishedQuest(quest: Quest) {
  if (!sql) {
    upsertFilePublishedQuest(quest);
    return quest;
  }

  await ensureTables();
  await sql`
    INSERT INTO questfire_published_quests (quest_id, payload, updated_at)
    VALUES (${quest.id}, ${JSON.stringify(quest)}::jsonb, NOW())
    ON CONFLICT (quest_id)
    DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
  `;
  return quest;
}

export async function updatePublishedQuest(questId: string, updater: (quest: Quest) => Quest) {
  if (!sql) {
    return updateFilePublishedQuest(questId, updater);
  }

  await ensureTables();
  const rows = await readPayloadRows<Quest>(sql`
    SELECT payload
    FROM questfire_published_quests
    WHERE quest_id = ${questId}
    LIMIT 1
  `);
  const current = rows[0]?.payload;
  if (!current) {
    return null;
  }

  const next = updater(current);
  await sql`
    UPDATE questfire_published_quests
    SET payload = ${JSON.stringify(next)}::jsonb, updated_at = NOW()
    WHERE quest_id = ${questId}
  `;
  return next;
}

export async function readJobs() {
  if (!sql) {
    return readFileJobs();
  }

  await ensureTables();
  const rows = await readPayloadRows<HybridVerificationJob>(sql`
    SELECT payload
    FROM questfire_verification_jobs
    ORDER BY updated_at ASC
  `);
  return rows.map((row) => row.payload);
}

export async function readQuestJobs(questId: string) {
  if (!sql) {
    return (await readJobs()).filter((job) => job.questId === questId);
  }

  await ensureTables();
  const rows = await readPayloadRows<HybridVerificationJob>(sql`
    SELECT payload
    FROM questfire_verification_jobs
    WHERE quest_id = ${questId}
    ORDER BY updated_at ASC
  `);
  return rows.map((row) => row.payload);
}

export async function writeJobs(jobs: HybridVerificationJob[]) {
  if (!sql) {
    writeFileJobs(jobs);
    return;
  }

  await ensureTables();
  await sql`DELETE FROM questfire_verification_jobs`;
  for (const job of jobs) {
    await upsertJob(job);
  }
}

export async function upsertJob(job: HybridVerificationJob) {
  if (!sql) {
    upsertFileJob(job);
    return job;
  }

  await ensureTables();
  await sql`
    INSERT INTO questfire_verification_jobs (submission_id, job_id, quest_id, status, updated_at, payload)
    VALUES (
      ${job.submissionId},
      ${job.id},
      ${job.questId},
      ${job.status},
      NOW(),
      ${JSON.stringify(job)}::jsonb
    )
    ON CONFLICT (submission_id)
    DO UPDATE SET
      job_id = EXCLUDED.job_id,
      quest_id = EXCLUDED.quest_id,
      status = EXCLUDED.status,
      updated_at = NOW(),
      payload = EXCLUDED.payload
  `;
  return job;
}

export async function findJobBySubmissionId(submissionId: string) {
  if (!sql) {
    return findFileJobBySubmissionId(submissionId);
  }

  await ensureTables();
  const rows = await readPayloadRows<HybridVerificationJob>(sql`
    SELECT payload
    FROM questfire_verification_jobs
    WHERE submission_id = ${submissionId}
    LIMIT 1
  `);
  return rows[0]?.payload ?? null;
}

export async function listRequestDrivenJobs(limit: number) {
  if (!sql) {
    return (await readJobs())
      .filter((job) => job.status === 'submitted' || job.status === 'manual-review')
      .slice(0, limit);
  }

  await ensureTables();
  const rows = await readPayloadRows<HybridVerificationJob>(sql`
    SELECT payload
    FROM questfire_verification_jobs
    WHERE status IN ('submitted', 'manual-review')
    ORDER BY updated_at ASC
    LIMIT ${limit}
  `);
  return rows.map((row) => row.payload);
}

export async function readPaymentIntents() {
  if (!sql) {
    return readFilePaymentIntents();
  }

  await ensureTables();
  const rows = await readPayloadRows<PaymentIntentRecord>(sql`
    SELECT payload
    FROM questfire_payment_intents
    ORDER BY updated_at ASC
  `);
  return rows.map((row) => row.payload);
}

export async function upsertPaymentIntent(intent: PaymentIntentRecord) {
  if (!sql) {
    upsertFilePaymentIntent(intent);
    return intent;
  }

  await ensureTables();
  await sql`
    INSERT INTO questfire_payment_intents (intent_id, intent_type, status, updated_at, payload)
    VALUES (
      ${intent.id},
      ${intent.intentType},
      ${intent.status},
      NOW(),
      ${JSON.stringify(intent)}::jsonb
    )
    ON CONFLICT (intent_id)
    DO UPDATE SET
      intent_type = EXCLUDED.intent_type,
      status = EXCLUDED.status,
      updated_at = NOW(),
      payload = EXCLUDED.payload
  `;
  return intent;
}

export async function findPaymentIntentById(intentId: string) {
  if (!sql) {
    return findFilePaymentIntentById(intentId);
  }

  await ensureTables();
  const rows = await readPayloadRows<PaymentIntentRecord>(sql`
    SELECT payload
    FROM questfire_payment_intents
    WHERE intent_id = ${intentId}
    LIMIT 1
  `);
  return rows[0]?.payload ?? null;
}
