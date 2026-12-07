import { randomUUID } from "node:crypto";
import { callAi, parseChoreSuggestions, parseSubtasks } from "@/lib/ai";
import { HttpError, jsonError, readJson, requireUser, str } from "@/lib/state";

const BREAKDOWN_INSTRUCTIONS =
  "Break the household chore into 3-7 small, concrete sub-tasks, each doable in about 5-10 minutes. Output only the sub-tasks, one per line, in a sensible order, no numbering, each under 10 words.";

const MOTIVATE_INSTRUCTIONS =
  "Reply as a warm, playful pet cat cheering on its human: 2-4 short plain-text sentences with encouragement and one tiny first step. If they want chore ideas, a routine or help with a messy space, end with a line CHORES: then 2-6 lines formatted: title | easy, medium, hard or epic | once, daily, or a weekday name for weekly. Titles under 8 words.";

const SUGGEST_INSTRUCTIONS =
  "Suggest 3-6 concrete household chores for the request. Output only lines formatted: title | easy, medium, hard or epic | once, daily, or a weekday name for weekly. Titles under 8 words, no numbering, no other text.";

const MODES = {
  breakdown: { max: 300, field: "Chore", instructions: BREAKDOWN_INSTRUCTIONS, tokens: 300 },
  motivate: { max: 1000, field: "Message", instructions: MOTIVATE_INSTRUCTIONS, tokens: 360 },
  suggest: { max: 300, field: "Request", instructions: SUGGEST_INSTRUCTIONS, tokens: 300 },
} as const;

export async function POST(request: Request) {
  try {
    // Verify the Neon Auth session on the server before calling the AI endpoint.
    const user = await requireUser();
    const body = await readJson(request);
    const mode = body.mode;
    if (mode !== "breakdown" && mode !== "motivate" && mode !== "suggest") throw new HttpError(400, "Unknown AI request.");
    const cfg = MODES[mode];
    const text = str(body.text, cfg.max, cfg.field);

    const result = await callAi({
      operation: "rewrite",
      input: mode === "breakdown" ? `Chore: ${text}` : mode === "suggest" ? `Suggest chores for: ${text}` : text,
      instructions: cfg.instructions,
      maxOutputTokens: cfg.tokens,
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
    const { reply, suggestions } = parseChoreSuggestions(result.output, mode === "motivate");
    if (mode === "suggest" && suggestions.length === 0) {
      return Response.json({ ok: false, state: "error", message: "Couldn't come up with chores. Try describing the room or routine." }, { status: 502 });
    }
    return Response.json({ ok: true, output: reply.slice(0, 2000), suggestions });
  } catch (err) {
    return jsonError(err);
  }
}
