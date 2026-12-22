// Runs before every page and API route: without a valid session nothing is served.
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, appPassword, sessionIsValid } from "@/lib/auth";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const password = appPassword();
  if (!password) {
    // Locally the app stays open without a password; anywhere deployed it stays shut.
    if (process.env.NODE_ENV === "development") return NextResponse.next();
    return new NextResponse("Sign-in is not configured: set APP_PASSWORD (at least 12 characters) in the environment variables and redeploy.", { status: 503 });
  }
  if (pathname === "/login" || pathname === "/api/login") return NextResponse.next();
  if (sessionIsValid(request.cookies.get(SESSION_COOKIE)?.value, password)) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL("/login", request.url);
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

// Everything except the build's own static files and the logo on the sign-in page.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon\\.ico$|elixir-logo\\.png$).*)"] };
