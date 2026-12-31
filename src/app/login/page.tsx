import { redirect } from "next/navigation";
import { SignInButton } from "@/components/AuthButtons";
import { ALLOWED_DOMAIN, currentUser, isAuthConfigured } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{ callbackUrl?: string | string[]; error?: string | string[] }>;
}

export default async function LoginPage({ searchParams }: PageProps) {
  if (await currentUser()) redirect("/");
  const { callbackUrl, error } = await searchParams;

  return (
    <div className="mx-auto mt-20 max-w-sm rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
      <h1 className="text-xl font-bold tracking-tight text-brand-indigo">Sign in</h1>
      <p className="mt-2 text-sm text-slate-500">Use your @{ALLOWED_DOMAIN} Google account.</p>
      {error && (
        <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error === "AccessDenied"
            ? `This Google account is not part of ${ALLOWED_DOMAIN}. Choose another account.`
            : "Signing in did not work. Please try again."}
        </p>
      )}
      <div className="mt-6">
        {isAuthConfigured() ? (
          <SignInButton callbackUrl={typeof callbackUrl === "string" ? callbackUrl : "/"} />
        ) : (
          <p role="alert" className="text-sm text-red-700">
            Sign-in is not set up on this server yet. See &ldquo;Sign-in&rdquo; in the README.
          </p>
        )}
      </div>
    </div>
  );
}
