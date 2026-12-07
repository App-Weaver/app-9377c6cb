import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "@/lib/auth/server";

export default async function proxy(request: NextRequest) {
  let auth;
  try {
    auth = getAuth();
  } catch {
    return NextResponse.redirect(new URL("/auth/sign-in", request.url));
  }
  return auth.middleware({ loginUrl: "/auth/sign-in" })(request);
}

export const config = {
  matcher: ["/app/:path*"],
};
