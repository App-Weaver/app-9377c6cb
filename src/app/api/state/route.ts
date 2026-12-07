import { jsonError, loadState, requireUser } from "@/lib/state";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ state: await loadState(user) });
  } catch (err) {
    return jsonError(err);
  }
}
