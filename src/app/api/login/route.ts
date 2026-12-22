import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SESSION_SECONDS, appPassword, createSession, passwordMatches, safeNext } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const next = safeNext(String(form.get("next") ?? ""));
  const password = appPassword();
  if (!password || !passwordMatches(String(form.get("password") ?? ""), password)) {
    await new Promise((resolve) => setTimeout(resolve, 1000)); // slows down guessing
    const back = new URL("/login", request.url);
    back.searchParams.set("error", "1");
    if (next !== "/") back.searchParams.set("next", next);
    return NextResponse.redirect(back, 303);
  }
  const response = NextResponse.redirect(new URL(next, request.url), 303);
  response.cookies.set(SESSION_COOKIE, createSession(password), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return response;
}
