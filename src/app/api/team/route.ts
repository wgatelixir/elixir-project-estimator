import { NextResponse } from "next/server";
import { loadTeam } from "@/lib/team";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await loadTeam());
}
