import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { TEAM_SETTINGS_ID } from "@/lib/team";
import { teamDaysOffSchema } from "@/lib/validation";
import { denyAnonymous } from "@/lib/auth";

/** Replaces the whole list of company days (days off for the whole team). Capacity only: no hours or price change. */
export async function PUT(request: NextRequest) {
  const denied = await denyAnonymous();
  if (denied) return denied;

  const parsed = teamDaysOffSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const daysOff = [...parsed.data.daysOff].sort((a, b) => a.from.localeCompare(b.from));
  const json = daysOff as unknown as Prisma.InputJsonValue;
  await prisma.teamSettings.upsert({ where: { id: TEAM_SETTINGS_ID }, create: { id: TEAM_SETTINGS_ID, daysOff: json }, update: { daysOff: json } });
  return NextResponse.json({ daysOff });
}
