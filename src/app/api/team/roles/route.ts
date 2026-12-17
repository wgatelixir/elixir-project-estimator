import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createTeamRoleSchema } from "@/lib/validation";

export async function POST(request: NextRequest) {
  const parsed = createTeamRoleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const existing = await prisma.teamRole.findUnique({ where: { name: parsed.data.name } });
  if (existing) {
    // Re-adding an archived role brings it back instead of failing on the unique name.
    const role = existing.archived
      ? await prisma.teamRole.update({ where: { id: existing.id }, data: { archived: false } })
      : existing;
    return NextResponse.json(role, { status: existing.archived ? 200 : 409 });
  }
  const last = await prisma.teamRole.aggregate({ _max: { sortOrder: true } });
  const role = await prisma.teamRole.create({
    data: { name: parsed.data.name, sortOrder: (last._max.sortOrder ?? 0) + 1 },
  });
  return NextResponse.json(role, { status: 201 });
}
