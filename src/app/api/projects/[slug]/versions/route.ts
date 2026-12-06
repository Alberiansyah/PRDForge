import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects, prdVersions } from "@/lib/db/schema";
import { eq, desc } from "drizzle-orm";
import { saveVersion } from "@/lib/generator";

export async function GET(_req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  const rows = db
    .select()
    .from(prdVersions)
    .where(eq(prdVersions.projectId, project.id))
    .orderBy(desc(prdVersions.versionNo))
    .all();
  return NextResponse.json({
    items: rows.map((r) => ({
      version_no: r.versionNo,
      language: r.language,
      trigger: r.trigger,
      trigger_detail: r.triggerDetail,
      created_at: r.createdAt,
      char_count: r.contentMd.length,
      prompt_tokens: r.promptTokens,
      completion_tokens: r.completionTokens,
    })),
  });
}

export async function POST(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  const body = await req.json().catch(() => ({}));

  if (body.action === "diff") {
    const v1 = Number(body.v1);
    const v2 = Number(body.v2);
    const rows = db.select().from(prdVersions).where(eq(prdVersions.projectId, project.id)).all();
    const a = rows.find((r) => r.versionNo === v1);
    const b = rows.find((r) => r.versionNo === v2);
    if (!a || !b) return NextResponse.json({ error: "Versi tidak ditemukan" }, { status: 404 });
    const { diffLines } = await import("@/lib/diff");
    return NextResponse.json({ diff: diffLines(a.contentMd, b.contentMd) });
  }

  if (body.action === "restore") {
    const v = Number(body.version_no);
    const row = db.select().from(prdVersions).where(eq(prdVersions.projectId, project.id)).all().find((r) => r.versionNo === v);
    if (!row) return NextResponse.json({ error: "Versi tidak ditemukan" }, { status: 404 });
    const saved = await saveVersion({
      projectId: project.id,
      contentMd: row.contentMd,
      language: row.language,
      trigger: "restore",
      triggerDetail: `dari v${row.versionNo}`,
      model: row.model,
    });
    return NextResponse.json({ new_version_no: saved.versionNo });
  }

  return NextResponse.json({ error: "action tidak dikenal" }, { status: 400 });
}
