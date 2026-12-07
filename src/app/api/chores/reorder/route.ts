import { db } from "@/lib/db";
import { CHORE_CATEGORIES, type ChoreCategory } from "@/lib/game";
import { HttpError, isUuid, withUser, readJson } from "@/lib/state";

/**
 * Saves a drag-and-drop order. With `stackId`, reorders the chores inside that stack;
 * with `category`, saves the order of a list section and switches it to custom order.
 */
export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const ids = Array.isArray(body.ids) ? body.ids.slice(0, 300) : [];
  if (ids.length === 0 || !ids.every((id): id is string => typeof id === "string" && isUuid(id))) {
    throw new HttpError(400, "Invalid order.");
  }
  const sql = await db();
  if (body.stackId !== undefined) {
    const stackId = String(body.stackId);
    if (!isUuid(stackId)) throw new HttpError(400, "Invalid stack.");
    await sql`
      UPDATE chores SET stack_pos = t.ord - 1
      FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS t(id, ord)
      WHERE chores.id = t.id AND chores.user_id = ${user.id} AND chores.stack_id = ${stackId}`;
    return null;
  }
  const category = body.category as ChoreCategory;
  if (!CHORE_CATEGORIES.includes(category)) throw new HttpError(400, "Invalid list.");
  await sql.transaction([
    sql`
      UPDATE chores SET sort_order = t.ord
      FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS t(id, ord)
      WHERE chores.id = t.id AND chores.user_id = ${user.id} AND chores.parent_id IS NULL`,
    sql`
      UPDATE profiles SET chore_sort = jsonb_set(COALESCE(chore_sort, '{}'::jsonb), ${[category]}::text[], '"custom"'::jsonb)
      WHERE user_id = ${user.id}`,
  ]);
  return null;
});
