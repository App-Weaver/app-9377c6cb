import "server-only";
import { neon, neonConfig, type NeonQueryFunction } from "@neondatabase/serverless";
import { migrations } from "../../migrations/index.mjs";

let client: NeonQueryFunction<false, false> | null = null;
let migrated: Promise<void> | null = null;

function getClient() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not configured");
    // Local development only: allow pointing the HTTP driver at a local Neon proxy.
    if (process.env.NODE_ENV !== "production" && process.env.NEON_LOCAL_FETCH_ENDPOINT) {
      neonConfig.fetchEndpoint = process.env.NEON_LOCAL_FETCH_ENDPOINT;
    }
    client = neon(url);
  }
  return client;
}

async function runMigrations(sql: NeonQueryFunction<false, false>) {
  await sql`CREATE TABLE IF NOT EXISTS app_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
  const rows = (await sql`SELECT id FROM app_migrations`) as { id: string }[];
  const applied = new Set(rows.map((r) => r.id));
  for (const m of migrations) {
    if (applied.has(m.id)) continue;
    await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(727274)`,
      ...m.statements.map((s: string) => sql.query(s)),
      sql`INSERT INTO app_migrations (id) VALUES (${m.id}) ON CONFLICT DO NOTHING`,
    ]);
  }
}

export async function db() {
  const sql = getClient();
  if (!migrated) {
    migrated = runMigrations(sql).catch((err) => {
      migrated = null;
      throw err;
    });
  }
  await migrated;
  return sql;
}
