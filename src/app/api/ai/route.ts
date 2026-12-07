import { randomUUID } from "node:crypto";
import { callAi, parseSubtasks } from "@/lib/ai";
import { HttpError, jsonError, readJson, requireUser, str } from "@/lib/state";

const BREAKDOWN_INSTRUCTIONS =
  "Break the household chore into 3-7 small, concrete sub-tasks, each doable in about 5-10 minutes. Output only the sub-tasks, one per line, in a sensible order, no numbering, each under 10 words.";

const MOTIVATE_INSTRUCTIONS =
  "Reply as a warm, playful virtual pet cat cheering on its human. In 2-4 short sentences, give encouragement and one tiny, practical first step for the task or feeling described. Plain text only. You may add one 'purr' or 'meow'.";

export async function POST(request: Request) {
  try {
    // Verify the Neon Auth session on the server before calling the AI endpoint.
    const user = await requireUser();
    const body = await readJson(request);
    const mode = body.mode;
    if (mode !== "breakdown" && mode !== "motivate") throw new HttpError(400, "Unknown AI request.");
    const text = str(body.text, mode === "breakdown" ? 300 : 1000, mode === "breakdown" ? "Chore" : "Message");

    const result = await callAi({
      operation: "rewrite",
      input: mode === "breakdown" ? `Chore: ${text}` : text,
      instructions: mode === "breakdown" ? BREAKDOWN_INSTRUCTIONS : MOTIVATE_INSTRUCTIONS,
      maxOutputTokens: mode === "breakdown" ? 300 : 220,
      idempotencyKey: `${mode}:${user.id.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 64)}:${randomUUID()}`,
    });

    if (!result.ok) {
      return Response.json({ ok: false, state: result.state, message: result.message }, { status: result.httpStatus });
    }
    if (mode === "breakdown") {
      const subtasks = parseSubtasks(result.output);
      if (subtasks.length === 0) {
        return Response.json({ ok: false, state: "error", message: "Couldn't come up with sub-tasks. Try rephrasing the chore." }, { status: 502 });
      }
      return Response.json({ ok: true, subtasks });
    }
    return Response.json({ ok: true, output: result.output.trim().slice(0, 2000) });
  } catch (err) {
    return jsonError(err);
  }
}
