import { db } from "@/lib/db";
import { CHORE_CATEGORIES, type ChoreCategory } from "@/lib/game";
import { HttpError, str, withUser, readJson } from "@/lib/state";

export const PATCH = withUser(async (user, request) => {
  const body = await readJson(request);
  const sql = await db();
  if (body.catName !== undefined) {
    const name = str(body.catName, 24, "Cat name");
    await sql`UPDATE profiles SET cat_name = ${name} WHERE user_id = ${user.id}`;
  }
  if (body.choreSort !== undefined) {
    const { category, mode } = (body.choreSort ?? {}) as { category?: ChoreCategory; mode?: string };
    if (!category || !CHORE_CATEGORIES.includes(category) || (mode !== "priority" && mode !== "custom")) {
      throw new HttpError(400, "Invalid sort.");
    }
    await sql`
      UPDATE profiles SET chore_sort = jsonb_set(COALESCE(chore_sort, '{}'::jsonb), ${[category]}::text[], ${JSON.stringify(mode)}::jsonb)
      WHERE user_id = ${user.id}`;
  }
  if (body.timezone !== undefined) {
    const tz = str(body.timezone, 64, "Timezone");
    const [valid] = await sql`SELECT 1 FROM pg_timezone_names WHERE name = ${tz}`;
    if (!valid) throw new HttpError(400, "Unknown timezone.");
    await sql`UPDATE profiles SET timezone = ${tz} WHERE user_id = ${user.id}`;
  }
  return null;
});
