import { randomUUID } from "node:crypto";
import { callAi, parseChoreSuggestions, parseSubtasks } from "@/lib/ai";
import { db } from "@/lib/db";
import { HttpError, jsonError, readJson, requireUser, str } from "@/lib/state";

const BREAKDOWN_INSTRUCTIONS =
  "Break the household chore into 3-7 small, concrete sub-tasks, each doable in about 5-10 minutes. Output only the sub-tasks, one per line, in a sensible order, no numbering, each under 10 words.";

const MOTIVATE_INSTRUCTIONS =
  "You are a warm, playful pet cat helping your human with home life. Reply in 2-3 short plain-text sentences. If the chat touches home, cleaning, mess, errands, routines or feeling stuck, end with CHORES: then 1-4 lines: title | easy, medium, hard or epic | once, daily, or a weekday name. Don't repeat their existing chores. Titles under 8 words.";

const SUGGEST_INSTRUCTIONS =
  "Suggest 3-6 concrete household chores for the request. Output only lines formatted: title | easy, medium, hard or epic | once, daily, or a weekday name for weekly. Titles under 8 words, no numbering, no other text.";

const MODES = {
  breakdown: { max: 300, field: "Chore", instructions: BREAKDOWN_INSTRUCTIONS, tokens: 300 },
  motivate: { max: 1000, field: "Message", instructions: MOTIVATE_INSTRUCTIONS, tokens: 360 },
  suggest: { max: 300, field: "Request", instructions: SUGGEST_INSTRUCTIONS, tokens: 300 },
} as const;

/** Messages that are probably about home life, where chore ideas are welcome even if the model forgot them. */
const HOME_TOPIC =
  /\b(chores?|clean\w*|tid(y|ying)|mess\w*|clutter\w*|declutter\w*|organi[sz]\w*|dish\w*|laundry|cloth\w*|room|kitchen|bath\w*|bed\w*|floor|vacuum\w*|sweep\w*|mop\w*|dust\w*|trash|garbage|recycl\w*|fridge|oven|sink|toilet|shower|house\w*|home|apartment|garage|yard|garden\w*|errands?|groceries|grocery|cook\w*|meal|routine|overwhelm\w*|procrastinat\w*|lazy|stuck|motivat\w*|start)\b/i;

type Turn = { from: "me" | "cat"; text: string };

function parseHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-8)
    .filter((t): t is Turn => !!t && typeof t === "object" && (t.from === "me" || t.from === "cat") && typeof t.text === "string")
    .map((t) => ({ from: t.from, text: t.text.trim().slice(0, 500) }))
    .filter((t) => t.text);
}

export async function POST(request: Request) {
  try {
    // Verify the Neon Auth session on the server before calling the AI endpoint.
    const user = await requireUser();
    const body = await readJson(request);
    const mode = body.mode;
    if (mode !== "breakdown" && mode !== "motivate" && mode !== "suggest") throw new HttpError(400, "Unknown AI request.");
    const cfg = MODES[mode];
    const text = str(body.text, cfg.max, cfg.field);

    const keyBase = `${user.id.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 64)}:${randomUUID()}`;
    let input = mode === "breakdown" ? `Chore: ${text}` : `Suggest chores for: ${text}`;
    let existing: string[] = [];
    if (mode !== "breakdown") {
      const sql = await db();
      const rows = (await sql`
        SELECT title FROM chores WHERE user_id = ${user.id} AND parent_id IS NULL
        ORDER BY created_at DESC LIMIT 40`) as { title: string }[];
      existing = rows.map((r) => r.title);
      const context = existing.length ? `Existing chores: ${existing.join("; ")}\n\n` : "Existing chores: none yet\n\n";
      if (mode === "suggest") input = `${context}Suggest chores for: ${text}`;
      else {
        const turns = parseHistory(body.history).map((t) => `${t.from === "me" ? "Human" : "Cat"}: ${t.text}`);
        input = `${context}Chat so far:\n${[...turns, `Human: ${text}`].join("\n")}`.slice(-8000);
      }
    }

    const result = await callAi({
      operation: "rewrite",
      input,
      instructions: cfg.instructions,
      maxOutputTokens: cfg.tokens,
      idempotencyKey: `${mode}:${keyBase}`,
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
    const known = new Set(existing.map((t) => t.toLowerCase()));
    const fresh = (list: ReturnType<typeof parseChoreSuggestions>["suggestions"]) => list.filter((c) => !known.has(c.title.toLowerCase()));
    const { reply, suggestions: parsed } = parseChoreSuggestions(result.output);
    let suggestions = fresh(parsed);

    // The chat reply skipped chore ideas on a home-related message: ask for them separately.
    if (mode === "motivate" && suggestions.length === 0 && HOME_TOPIC.test(text)) {
      const followUp = await callAi({
        operation: "rewrite",
        input: `${input}\n\nSuggest chores that fit this chat.`.slice(-8000),
        instructions: SUGGEST_INSTRUCTIONS,
        maxOutputTokens: 200,
        idempotencyKey: `suggest:${keyBase}`,
      });
      if (followUp.ok) suggestions = fresh(parseChoreSuggestions(followUp.output).suggestions).slice(0, 4);
    }

    if (mode === "suggest" && suggestions.length === 0) {
      return Response.json({ ok: false, state: "error", message: "Couldn't come up with chores. Try describing the room or routine." }, { status: 502 });
    }
    const output = mode === "motivate" ? reply || (suggestions.length ? "" : result.output.trim()) : "";
    return Response.json({ ok: true, output: output.slice(0, 2000), suggestions });
  } catch (err) {
    return jsonError(err);
  }
}
