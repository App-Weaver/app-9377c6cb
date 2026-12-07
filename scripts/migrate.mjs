import { neon } from "@neondatabase/serverless";
import { migrations } from "../migrations/index.mjs";

const url = process.env.DATABASE_URL;
if (!url) {
  console.log("[migrate] DATABASE_URL not set; skipping (migrations also run lazily at runtime).");
  process.exit(0);
}

const sql = neon(url);
try {
  await sql`CREATE TABLE IF NOT EXISTS app_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
  const rows = await sql`SELECT id FROM app_migrations`;
  const applied = new Set(rows.map((r) => r.id));
  for (const m of migrations) {
    if (applied.has(m.id)) continue;
    await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(727274)`,
      ...m.statements.map((s) => sql.query(s)),
      sql`INSERT INTO app_migrations (id) VALUES (${m.id}) ON CONFLICT DO NOTHING`,
    ]);
    console.log(`[migrate] applied ${m.id}`);
  }
  console.log("[migrate] schema up to date");
} catch (err) {
  console.error("[migrate] failed:", err instanceof Error ? err.message : "unknown error");
  process.exit(1);
}
