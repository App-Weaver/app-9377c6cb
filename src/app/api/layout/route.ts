import { db } from "@/lib/db";
import { FIXTURES, clampFixture, type FixtureId } from "@/lib/game";
import { HttpError, withUser, readJson } from "@/lib/state";

/** Moves a built-in habitat fixture (window, wall art, plant, rug, cushion or food bowl). */
export const PATCH = withUser(async (user, request) => {
  const body = await readJson(request);
  const item = body.item as FixtureId;
  if (!FIXTURES.includes(item)) throw new HttpError(404, "Unknown item.");
  if (typeof body.x !== "number" || typeof body.y !== "number" || !Number.isFinite(body.x) || !Number.isFinite(body.y)) {
    throw new HttpError(400, "Invalid position.");
  }
  const pos = clampFixture(item, body.x, body.y);
  const sql = await db();
  await sql`
    UPDATE profiles SET layout = jsonb_set(COALESCE(layout, '{}'::jsonb), ${[item]}::text[], ${JSON.stringify(pos)}::jsonb)
    WHERE user_id = ${user.id}`;
  return {};
});
