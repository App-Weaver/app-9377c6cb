import "server-only";
import { createNeonAuth, type NeonAuth } from "@neondatabase/auth/next/server";

let instance: NeonAuth | null = null;

export function getAuth(): NeonAuth {
  if (!instance) {
    const baseUrl = process.env.NEON_AUTH_BASE_URL;
    const secret = process.env.NEON_AUTH_COOKIE_SECRET;
    if (!baseUrl || !secret) throw new Error("Neon Auth is not configured");
    instance = createNeonAuth({ baseUrl, cookies: { secret } });
  }
  return instance;
}

export type SessionUser = { id: string; name: string | null; email: string | null };

/** Verifies the Neon Auth session on the server. Returns null when signed out. */
export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const { data } = await getAuth().getSession();
    const user = data?.user;
    if (!user?.id) return null;
    return { id: user.id, name: user.name ?? null, email: user.email ?? null };
  } catch {
    return null;
  }
}
