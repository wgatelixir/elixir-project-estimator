import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

// Everything needs a signed-in user, except signing in itself. Pages and API
// handlers check again themselves (src/lib/auth.ts), so a gap in this matcher
// does not expose data. Without NEXTAUTH_SECRET nobody gets in.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/login" || pathname.startsWith("/api/auth/")) return NextResponse.next();

  const secret = process.env.NEXTAUTH_SECRET;
  const token = secret ? await getToken({ req: request, secret }) : null;
  if (token?.email) return NextResponse.next();

  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("callbackUrl", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|elixir-logo.png).*)"],
};
