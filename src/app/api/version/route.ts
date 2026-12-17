import { connection } from "next/server";

/** The deployed build's version, so open tabs can notice a new deployment. */
export async function GET() {
  await connection();
  return Response.json({ version: process.env.APP_VERSION ?? "" }, { headers: { "Cache-Control": "no-store" } });
}
