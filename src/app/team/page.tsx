import { loadTeam } from "@/lib/team";
import { TeamManager } from "@/components/TeamManager";
import { requirePageUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  await requirePageUser();
  const team = await loadTeam();
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight text-brand-indigo">Team</h1>
      <p className="mt-1 text-sm text-slate-500">
        The roles Elixir staffs projects with, and the people who fill them. Pick them per activity on an
        estimation (editor line, or the Planning tab) so the project plan knows who does what. Archive instead of
        deleting: estimations that already use a role or person keep showing the name.
      </p>
      <TeamManager initial={team} />
    </div>
  );
}
