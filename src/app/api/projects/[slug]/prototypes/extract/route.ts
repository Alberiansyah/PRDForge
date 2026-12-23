import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects, pagePrototypes } from "@/lib/db/schema";
import { eq, asc } from "drizzle-orm";
import { uuid } from "@/lib/crypto";
import { latestVersion } from "@/lib/generator";
import { getLlmConfig, llmComplete } from "@/lib/llm";
import { extractPagesPrompt, normalizeKind } from "@/lib/prompts";
import { extractPagesFromPrd, parseExtractedPagesJson, prototypeToJson, type ExtractedPage } from "@/lib/prototype";

export const maxDuration = 300;

/** POST: ekstrak daftar halaman dari PRD terbaru (deterministik → fallback LLM) & upsert. */
export async function POST(_req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const latest = await latestVersion(project.id);
  if (!latest) {
    return NextResponse.json({ error: "PRD belum ada — generate PRD dulu sebelum mengekstrak halaman." }, { status: 400 });
  }

  const kind = normalizeKind(project.meta?.kind);
  let pages: ExtractedPage[] = extractPagesFromPrd(latest.contentMd, kind);
  let source: "deterministic" | "llm" | "none" = pages.length ? "deterministic" : "none";

  if (!pages.length) {
    try {
      const cfg = getLlmConfig();
      const raw = await llmComplete(
        cfg,
        extractPagesPrompt(latest.language),
        `Nama produk: ${project.name}\nJenis PRD: ${kind}\nTarget user: ${project.meta?.targetUser ?? "(tidak disebut)"}\n\nPRD terbaru (v${latest.versionNo}):\n${latest.contentMd.slice(0, 60000)}\n\nKeluarkan array JSON daftar halaman utama produk.`,
        Math.min(cfg.maxTokens, 4096)
      );
      pages = parseExtractedPagesJson(raw);
      if (pages.length) source = "llm";
    } catch (err) {
      return NextResponse.json(
        {
          error: `PRD tidak memiliki daftar halaman terstruktur dan fallback LLM gagal: ${
            err instanceof Error ? err.message : String(err)
          }`,
        },
        { status: 502 }
      );
    }
    if (!pages.length) {
      return NextResponse.json(
        { error: "Tidak menemukan daftar halaman di PRD (section Halaman & Alur UI kosong/tidak terstruktur). Tambahkan halaman secara manual." },
        { status: 502 }
      );
    }
  }

  const existingRows = db
    .select()
    .from(pagePrototypes)
    .where(eq(pagePrototypes.projectId, project.id))
    .all();
  const byKey = new Map(existingRows.map((r) => [r.pageKey, r]));

  let added = 0;
  let kept = 0;
  const now = Date.now();
  for (const page of pages) {
    const existing = byKey.get(page.pageKey);
    if (existing) {
      kept++;
      // Pertahankan HTML/versi yang sudah digenerate; hanya isi metadata yang masih kosong.
      const patch: { route?: string; summary?: string } = {};
      if (!existing.route && page.route) patch.route = page.route;
      if (!existing.summary && page.summary) patch.summary = page.summary;
      if (Object.keys(patch).length) {
        db.update(pagePrototypes)
          .set({ ...patch, updatedAt: now })
          .where(eq(pagePrototypes.id, existing.id))
          .run();
      }
      continue;
    }
    db.insert(pagePrototypes)
      .values({
        id: uuid(),
        projectId: project.id,
        pageKey: page.pageKey,
        title: page.title,
        route: page.route,
        summary: page.summary,
        htmlContent: "",
        lastInstruction: null,
        versionNo: 0,
        model: null,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    added++;
  }

  const rows = db
    .select()
    .from(pagePrototypes)
    .where(eq(pagePrototypes.projectId, project.id))
    .orderBy(asc(pagePrototypes.createdAt))
    .all();

  return NextResponse.json({
    added,
    kept,
    source,
    prototypes: rows.map(prototypeToJson),
  });
}
