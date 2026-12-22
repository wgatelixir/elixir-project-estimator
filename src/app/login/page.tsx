export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <div className="mx-auto mt-20 max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="mb-4 text-lg font-semibold">Sign in</h1>
      <form method="post" action="/api/login" className="space-y-3">
        <input type="hidden" name="next" value={next ?? ""} />
        <label className="block text-sm text-slate-600">
          Team password
          <input type="password" name="password" required autoFocus autoComplete="current-password" className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5" />
        </label>
        {error && <p className="text-sm text-red-600">Wrong password.</p>}
        <button type="submit" className="w-full rounded bg-brand-indigo px-3 py-2 text-sm font-semibold text-white">
          Sign in
        </button>
      </form>
    </div>
  );
}
