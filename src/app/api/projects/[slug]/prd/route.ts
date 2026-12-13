import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects, prdVersions, validationResults } from "@/lib/db/schema";
import { uuid } from "@/lib/crypto";
import { eq } from "drizzle-orm";
import { latestVersion } from "@/lib/generator";

export async function PUT(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const content = String(body.content_md ?? "");
  if (!content.trim()) return NextResponse.json({ error: "content_md kosong" }, { status: 400 });

  const makeVersion = body.make_version !== false;
  const last = await latestVersion(project.id);

  // update konten versi terakhir bila tidak minta versi baru; kalau tidak, buat snapshot manual_save
  if (last && !makeVersion) {
    db.update(prdVersions).set({ contentMd: content }).where(eq(prdVersions.id, last.id)).run();
    db.delete(validationResults).where(eq(validationResults.prdVersionId, last.id)).run();
    // validasi ulang tanpa bikin versi: simpan hasil validasi sesuai kind proyek
    const { validateByKind } = await import("@/lib/validate");
    const { normalizeKind } = await import("@/lib/prompts");
    const kind = normalizeKind(project.meta?.kind);
    const srcName = kind === "new" && project.sourceProjectId
      ? db.select({ name: projects.name }).from(projects).where(eq(projects.id, project.sourceProjectId)).get()?.name ?? null
      : null;
    const checks = validateByKind(content, last.language, kind, srcName);
    for (const c of checks) {
      db.insert(validationResults)
        .values({ id: uuid(), prdVersionId: last.id, checkKey: c.key, status: c.status, detail: c.detail })
        .run();
    }
    return NextResponse.json({ version_no: last.versionNo, saved_at: Date.now(), revalidated: true });
  }

  const { saveVersion } = await import("@/lib/generator");
  const { formatChecks } = await import("@/lib/sse");
  const saved = await saveVersion({
    projectId: project.id,
    contentMd: content,
    language: last?.language ?? project.outputLanguage,
    trigger: "manual_save",
    model: last?.model ?? null,
  });
  return NextResponse.json({ version_no: saved.versionNo, saved_at: Date.now(), checks: formatChecks(saved.checks) });
}

export async function GET(_req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  const latest = await latestVersion(project.id);
  return NextResponse.json({
    content_md: latest?.contentMd ?? null,
    version_no: latest?.versionNo ?? null,
    language: latest?.language ?? project.outputLanguage,
  });
}
