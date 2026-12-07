import { db } from "@/lib/db";
import { MAX_PLACED_DECOR, clampDecorScale } from "@/lib/game";
import { HttpError, isUuid, withUser, readJson } from "@/lib/state";

function coord(v: unknown, min: number, max: number) {
  if (v === undefined) return null;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new HttpError(400, "Invalid position.");
  return Math.round(Math.max(min, Math.min(max, v)) * 10) / 10;
}

/** Move or resize a decoration, or place it in / put it away from the habitat. */
export const PATCH = withUser(async (user, request, params) => {
  const id = params.id ?? "";
  if (!isUuid(id)) throw new HttpError(404, "Decoration not found.");
  const body = await readJson(request);
  const x = coord(body.x, 3, 97);
  const y = coord(body.y, 0, 85);
  if (body.scale !== undefined && (typeof body.scale !== "number" || !Number.isFinite(body.scale))) throw new HttpError(400, "Invalid size.");
  const scale = body.scale === undefined ? null : clampDecorScale(body.scale as number);
  const placed = body.placed === undefined ? null : body.placed === true;
  const sql = await db();
  const rows = await sql`
    UPDATE habitat_decor
    SET x = COALESCE(${x}::real, x), y = COALESCE(${y}::real, y), scale = COALESCE(${scale}::real, scale), placed = COALESCE(${placed}::boolean, placed)
    WHERE id = ${id} AND user_id = ${user.id}
      AND (${placed}::boolean IS NOT TRUE OR placed OR
        (SELECT count(*) FROM habitat_decor WHERE user_id = ${user.id} AND placed) < ${MAX_PLACED_DECOR})
    RETURNING 1`;
  if (rows.length === 0) {
    const [exists] = await sql`SELECT 1 FROM habitat_decor WHERE id = ${id} AND user_id = ${user.id}`;
    if (!exists) throw new HttpError(404, "Decoration not found.");
    throw new HttpError(400, `Your habitat can show up to ${MAX_PLACED_DECOR} decorations. Put one away first.`);
  }
  return {};
});
