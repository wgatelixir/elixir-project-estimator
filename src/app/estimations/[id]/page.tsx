import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { toRecord } from "@/lib/serialize";
import { loadTeam } from "@/lib/team";
import { EstimationEditor } from "@/components/editor/EstimationEditor";
import { requirePageUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function EstimationPage({ params }: PageProps) {
  await requirePageUser();
  const { id } = await params;
  const row = await prisma.estimation.findUnique({ where: { id } });
  if (!row) notFound();

  const team = await loadTeam();

  return <EstimationEditor initial={toRecord(row)} team={team} />;
}
