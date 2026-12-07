import { sweepReminders } from "@/lib/push";

/** Scheduled reminder sweep (see vercel.json). Safe to repeat: reminders are once per kind per day. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  const fromCron = secret ? auth === `Bearer ${secret}` : (request.headers.get("user-agent") ?? "").startsWith("vercel-cron/");
  if (!fromCron) return Response.json({ error: "Not allowed." }, { status: 401 });
  try {
    return Response.json(await sweepReminders());
  } catch (err) {
    console.error("Reminder cron failed", err instanceof Error ? err.message : "unknown");
    return Response.json({ error: "Sweep failed." }, { status: 500 });
  }
}
