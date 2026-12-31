import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";

/** Google Workspace accounts of this domain can sign in, plus the addresses in EXTRA_ALLOWED_EMAILS. */
export const ALLOWED_DOMAIN = "elixir-solutions.nl";

/** Comma-separated full addresses; kept out of the code because they are personal. */
function extraAllowedEmails(): string[] {
  return (process.env.EXTRA_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/** `hd` is Google's own statement that the account belongs to that Workspace; an email ending in the domain is not enough. */
export function isAllowedGoogleProfile(profile: unknown): boolean {
  const p = profile as { hd?: string; email?: string; email_verified?: boolean } | null | undefined;
  if (!p?.email || p.email_verified !== true) return false;
  return p.hd === ALLOWED_DOMAIN || extraAllowedEmails().includes(p.email.toLowerCase());
}

export function isAuthConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.NEXTAUTH_SECRET);
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      authorization: { params: { prompt: "select_account" } },
    }),
  ],
  secret: process.env.NEXTAUTH_SECRET,
  // A signed cookie, no session table. It cannot be withdrawn, so someone whose
  // Google account is closed keeps access for at most this long.
  session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    signIn: ({ account, profile }) => account?.provider === "google" && isAllowedGoogleProfile(profile),
  },
};

export interface CurrentUser {
  name: string;
  email: string;
}

export async function currentUser(): Promise<CurrentUser | null> {
  if (!process.env.NEXTAUTH_SECRET) return null;
  const user = (await getServerSession(authOptions))?.user;
  return user?.email ? { name: user.name || user.email, email: user.email } : null;
}

/** First line of every API handler: `const denied = await denyAnonymous(); if (denied) return denied;` */
export async function denyAnonymous(): Promise<NextResponse | null> {
  return (await currentUser()) ? null : NextResponse.json({ error: "Not signed in" }, { status: 401 });
}

/** First line of every page. */
export async function requirePageUser(): Promise<void> {
  if (!(await currentUser())) redirect("/login");
}
