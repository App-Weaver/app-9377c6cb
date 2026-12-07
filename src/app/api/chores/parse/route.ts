import { callAi, parseChoreSuggestions } from "@/lib/ai";
import type { ChoreSuggestion } from "@/lib/game";
import { jsonError, readJson, requireUser, str } from "@/lib/state";

const INSTRUCTIONS =
  "Extract the one household chore described. Reply with a single line: title | difficulty | schedule. " +
  "Title: short imperative, at most 8 words, no schedule words. Difficulty: easy, medium, hard or epic (medium if unsure). " +
  "Schedule: once, daily, or a weekday name if it repeats weekly. No other text.";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Fills gaps from obvious words in the sentence itself, e.g. "every Tuesday". */
function withHints(s: ChoreSuggestion, text: string): ChoreSuggestion {
  const t = text.toLowerCase();
  const day = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d.slice(0, 3)}(${d.slice(3)}|s)?\\b`).test(t));
  if (s.recurrence === "once" && day >= 0 && /\b(every|each|weekly|on)\b/.test(t)) return { ...s, recurrence: "weekly", weekday: day };
  if (s.recurrence === "once" && /\b(daily|every ?day|each day|every morning|every night|every evening)\b/.test(t)) return { ...s, recurrence: "daily", weekday: null };
  if (s.recurrence === "weekly" && s.weekday === null && day >= 0) return { ...s, weekday: day };
  return s;
}

/** Turns a typed sentence into a chore draft the user reviews before saving. Nothing is saved here. */
export async function POST(request: Request) {
  try {
    await requireUser();
    const body = await readJson(request);
    const text = str(body.text, 300, "Sentence");
    const result = await callAi({ operation: "extract", input: text, instructions: INSTRUCTIONS, maxOutputTokens: 60 });
    if (!result.ok) return Response.json({ ok: false, state: result.state, message: result.message }, { status: result.httpStatus });
    const [first] = parseChoreSuggestions(result.output).suggestions;
    if (!first) {
      return Response.json({ ok: false, state: "error", message: "Couldn't make sense of that. Fill in the details below." }, { status: 502 });
    }
    return Response.json({ suggestion: withHints(first, text) });
  } catch (err) {
    return jsonError(err);
  }
}
