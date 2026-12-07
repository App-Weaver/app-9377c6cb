import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "@/lib/auth/server";

const LOGIN_PATH = "/auth/sign-in";

/**
 * Refreshes Neon Auth sessions and completes OAuth sign-in on /app. Signing in is optional:
 * visitors without a session play as guests, so the login redirect is skipped.
 */
export default async function proxy(request: NextRequest) {
  let auth;
  try {
    auth = getAuth();
  } catch {
    return NextResponse.next();
  }
  const res = await auth.middleware({ loginUrl: LOGIN_PATH })(request);
  const location = res.headers.get("location");
  if (res.status >= 300 && res.status < 400 && location && new URL(location, request.url).pathname === LOGIN_PATH) {
    return NextResponse.next();
  }
  return res;
}

export const config = {
  matcher: ["/app/:path*"],
};
