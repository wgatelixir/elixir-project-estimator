import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createTeamMemberSchema } from "@/lib/validation";
import { denyAnonymous } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const denied = await denyAnonymous();
  if (denied) return denied;

  const parsed = createTeamMemberSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const member = await prisma.teamMember.create({
    data: { name: parsed.data.name, roleId: parsed.data.roleId ?? null },
  });
  return NextResponse.json(member, { status: 201 });
}
