import { NextResponse } from "next/server";
import { loadTeam } from "@/lib/team";
import { denyAnonymous } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await denyAnonymous();
  if (denied) return denied;

  return NextResponse.json(await loadTeam());
}
