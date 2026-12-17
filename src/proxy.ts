import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "@/lib/auth/server";

const LOGIN_PATH = "/auth/sign-in";
const VERIFIER = "neon_auth_session_verifier";
const isProtected = (pathname: string) => pathname === "/app" || pathname.startsWith("/app/");

/**
 * Completes Neon Auth sign-in (exchanging the OAuth session verifier for a cookie) and refreshes
 * sessions on /app. Signing in is optional there: visitors without a session play as guests, so
 * the login redirect is skipped. Every other page stays public.
 */
export default async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if (!searchParams.has(VERIFIER) && !isProtected(pathname)) return NextResponse.next();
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
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon\\.ico|icon\\.png|apple-icon\\.png|manifest\\.webmanifest|sw\\.js|icons/|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml|js|css|woff2?)$).*)",
  ],
};
