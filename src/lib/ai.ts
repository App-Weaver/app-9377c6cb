import "server-only";
import type { ChoreSuggestion } from "@/lib/game";

export type AiOperation = "summarize" | "rewrite" | "classify" | "extract";

export type AiFailureState = "disabled" | "quota" | "rate_limited" | "unavailable" | "error";

export type AiResult =
  | { ok: true; output: string }
  | { ok: false; state: AiFailureState; message: string; httpStatus: number };

const IDEMPOTENCY_RE = /^[A-Za-z0-9._:-]{1,256}$/;

export async function callAi(req: {
  operation: AiOperation;
  input: string;
  instructions?: string;
  maxOutputTokens?: number;
  idempotencyKey?: string;
}): Promise<AiResult> {
  const url = process.env.APP_GENERATOR_AI_URL;
  const token = process.env.APP_GENERATOR_AI_TOKEN;
  if (!url || !token) {
    return { ok: false, state: "disabled", message: "AI help isn't enabled for this app right now.", httpStatus: 403 };
  }

  const body: Record<string, unknown> = {
    operation: req.operation,
    input: req.input.slice(0, 8000),
  };
  if (req.instructions) body.instructions = req.instructions.slice(0, 400);
  if (req.maxOutputTokens) body.maxOutputTokens = Math.min(512, Math.max(16, Math.round(req.maxOutputTokens)));
  if (req.idempotencyKey && IDEMPOTENCY_RE.test(req.idempotencyKey)) body.idempotencyKey = req.idempotencyKey;

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return { ok: false, state: "unavailable", message: "Mochi's thinking cap is unreachable right now. Try again soon.", httpStatus: 503 };
  }

  if (res.ok) {
    try {
      const data = (await res.json()) as { output?: unknown };
      if (typeof data.output === "string") return { ok: true, output: data.output };
    } catch {}
    return { ok: false, state: "error", message: "The AI returned an unexpected response.", httpStatus: 502 };
  }

  let code = "";
  try {
    const data = (await res.json()) as { error?: unknown; code?: unknown };
    const raw = typeof data.error === "string" ? data.error : typeof data.code === "string" ? data.code : "";
    code = raw;
    if (!code && data.error && typeof data.error === "object") {
      const inner = (data.error as { code?: unknown }).code;
      if (typeof inner === "string") code = inner;
    }
  } catch {}

  if (res.status === 403) {
    return { ok: false, state: "disabled", message: "AI help is currently disabled for this app.", httpStatus: 403 };
  }
  if (res.status === 429) {
    if (code === "quota_exceeded") {
      return { ok: false, state: "quota", message: "You've reached the AI usage limit for now. Your cat believes in you anyway!", httpStatus: 429 };
    }
    return {
      ok: false,
      state: "rate_limited",
      message:
        code === "concurrency_limited"
          ? "Mochi is already thinking about another request. Try again in a moment."
          : "Too many requests. Give Mochi a few seconds to catch its breath.",
      httpStatus: 429,
    };
  }
  if (res.status === 503) {
    return {
      ok: false,
      state: code === "platform_quota_exceeded" ? "quota" : "unavailable",
      message:
        code === "platform_quota_exceeded"
          ? "AI help has reached its platform limit for now. Please try again later."
          : "AI help is temporarily unavailable. Please try again later.",
      httpStatus: 503,
    };
  }
  return { ok: false, state: "error", message: "Something went wrong asking the AI. Please try again.", httpStatus: 502 };
}

const DIFFICULTY_WORDS: Record<string, number> = { easy: 1, medium: 2, hard: 3, epic: 4 };
const WEEKDAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/**
 * Parses chore suggestions written as "title | difficulty | schedule" lines into validated,
 * plain-text data. Anything before a "CHORES:" marker is returned as the chat reply.
 */
export function parseChoreSuggestions(output: string, requireMarker: boolean): { reply: string; suggestions: ChoreSuggestion[] } {
  const marker = output.search(/^\s*\**\s*chores\s*:?\**\s*$/im);
  if (marker === -1 && requireMarker) return { reply: output.trim(), suggestions: [] };
  const reply = marker === -1 ? "" : output.slice(0, marker).trim();
  const body = marker === -1 ? output : output.slice(marker).replace(/^[^\n]*\n?/, "");
  const seen = new Set<string>();
  const suggestions: ChoreSuggestion[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (!line.includes("|")) continue;
    const [rawTitle, rawDifficulty = "", rawSchedule = ""] = line.split("|").map((p) => p.replace(/[*_`#]/g, "").trim());
    const title = rawTitle.replace(/^\s*(?:[-•–]|\d+[.)]|\[\s?\])\s*/, "").trim();
    if (title.length < 2 || title.length > 120 || seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    const difficulty = DIFFICULTY_WORDS[rawDifficulty.toLowerCase().split(/\s/)[0]] ?? 2;
    const schedule = rawSchedule.toLowerCase();
    const day = WEEKDAY_NAMES.findIndex((d) => new RegExp(`\\b${d}`).test(schedule));
    const recurrence = day >= 0 ? "weekly" : /daily|every ?day/.test(schedule) ? "daily" : "once";
    suggestions.push({ title, difficulty, recurrence, weekday: day >= 0 ? day : null });
    if (suggestions.length >= 6) break;
  }
  return { reply, suggestions };
}

/** Parses a model's list output into clean, short plain-text lines. */
export function parseSubtasks(output: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const line of output.split(/\r?\n/)) {
    const cleaned = line
      .replace(/^\s*(?:[-*•–]|\d+[.)]|\[\s?\])\s*/, "")
      .replace(/[*_`#]/g, "")
      .trim();
    if (cleaned.length < 2 || cleaned.length > 120) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(cleaned);
    if (items.length >= 8) break;
  }
  return items;
}
