import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { updateTeamMemberSchema } from "@/lib/validation";
import { denyAnonymous } from "@/lib/auth";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const denied = await denyAnonymous();
  if (denied) return denied;

  const { id } = await params;
  const parsed = updateTeamMemberSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  try {
    const member = await prisma.teamMember.update({ where: { id }, data: parsed.data });
    return NextResponse.json(member);
  } catch {
    return NextResponse.json({ error: "Could not update member" }, { status: 404 });
  }
}
