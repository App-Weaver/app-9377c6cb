import "server-only";
import type { NeonQueryFunction } from "@neondatabase/serverless";

type Sql = NeonQueryFunction<false, false>;

let zones: Promise<string[]> | null = null;
const resolved = new Map<string, string | null>();

function offsetMinutes(tz: string, at: Date): number | null {
  try {
    const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value;
    const m = name?.match(/^GMT(?:([+-])(\d{2}):(\d{2}))?$/);
    if (!m) return null;
    return m[1] ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  } catch {
    return null;
  }
}

/**
 * Maps a browser timezone to one Postgres knows. Browsers often report legacy aliases such as
 * "America/Indianapolis" or "Asia/Calcutta" that Postgres rejects; those resolve to a Postgres zone
 * with the same UTC offsets all year, preferring the same city, then the same region.
 */
export async function resolveTimezone(sql: Sql, tz: string): Promise<string | null> {
  if (resolved.has(tz)) return resolved.get(tz)!;
  zones ??= sql`SELECT name FROM pg_timezone_names WHERE name NOT LIKE 'posix/%'`
    .then((rows) => rows.map((r) => String(r.name)))
    .catch((err) => {
      zones = null;
      throw err;
    });
  const names = await zones;
  let match: string | null = names.includes(tz) ? tz : null;
  if (!match) {
    const year = new Date().getUTCFullYear();
    const samples = Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(year, Math.floor(i / 2), i % 2 ? 16 : 1, 12)));
    const want = samples.map((d) => offsetMinutes(tz, d));
    if (want.every((o) => o !== null)) {
      const parts = tz.split("/");
      const same = names.filter((n) => samples.every((d, i) => offsetMinutes(n, d) === want[i]));
      match = same.find((n) => parts.length > 1 && n.endsWith(`/${parts.at(-1)}`)) ?? same.find((n) => n.startsWith(`${parts[0]}/`)) ?? same.find((n) => !n.startsWith("Etc/")) ?? same[0] ?? null;
    }
  }
  resolved.set(tz, match);
  return match;
}
