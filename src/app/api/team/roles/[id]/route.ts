import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { updateTeamRoleSchema } from "@/lib/validation";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const parsed = updateTeamRoleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  try {
    const role = await prisma.teamRole.update({ where: { id }, data: parsed.data });
    return NextResponse.json(role);
  } catch {
    // Unknown id, or the new name is already taken by another role.
    return NextResponse.json({ error: "Could not update role" }, { status: 409 });
  }
}
