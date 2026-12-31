"use client";

import { signIn, signOut } from "next-auth/react";

export function SignInButton({ callbackUrl }: { callbackUrl: string }) {
  return (
    <button
      type="button"
      onClick={() => signIn("google", { callbackUrl })}
      className="w-full rounded-md bg-brand-indigo px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
    >
      Sign in with Google
    </button>
  );
}

export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: "/login" })}
      className="transition-colors hover:text-brand-crimson"
    >
      Sign out
    </button>
  );
}
