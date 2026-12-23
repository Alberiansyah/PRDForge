import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects, pagePrototypes } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { getLlmConfig, llmComplete } from "@/lib/llm";
import { latestVersion } from "@/lib/generator";
import { normalizeKind, prototypePrompt } from "@/lib/prompts";
import {
  FALLBACK_DESIGN_CONTEXT,
  isValidPageKey,
  isValidPrototypeHtml,
  prototypeToJson,
  stripPrototypeHtmlOutput,
} from "@/lib/prototype";

export const maxDuration = 300;

/** POST: generate baru atau iterasi ulang HTML/CSS prototype untuk pageKey. */
export async function POST(req: NextRequest, ctx: { params: { slug: string; pageKey: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const pageKey = ctx.params.pageKey;
  if (!isValidPageKey(pageKey)) return NextResponse.json({ error: "page_key tidak valid" }, { status: 400 });

  const latest = await latestVersion(project.id);
  if (!latest) {
    return NextResponse.json({ error: "PRD belum ada — generate PRD dulu sebelum membuat prototype." }, { status: 400 });
  }

  const prototype = db
    .select()
    .from(pagePrototypes)
    .where(and(eq(pagePrototypes.projectId, project.id), eq(pagePrototypes.pageKey, pageKey)))
    .get();
  if (!prototype) return NextResponse.json({ error: "Halaman prototype tidak ditemukan" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const instruction = typeof body.instruction === "string" ? body.instruction.trim().slice(0, 2000) : "";
  const viewportHint = body.viewport_hint === "mobile" || body.viewport_hint === "desktop" ? body.viewport_hint : "desktop";

  const kind = normalizeKind(project.meta?.kind);
  const parentProj =
    project.sourceProjectId && kind !== "new"
      ? db.select({ designMd: projects.designMd, name: projects.name }).from(projects).where(eq(projects.id, project.sourceProjectId)).get()
      : null;
  const designContext =
    project.designMd?.trim() ||
    parentProj?.designMd?.trim() ||
    "";
  const designBlock = designContext
    ? `DESIGN.md (sumber kebenaran visual — wajib diikuti):\n${designContext}`
    : FALLBACK_DESIGN_CONTEXT;

  const previousHtml = prototype.htmlContent?.trim() ?? "";
  const isIteration = previousHtml.length > 0;

  const user = `Nama produk: ${project.name}
Jenis PRD: ${kind}
Target user: ${project.meta?.targetUser ?? "(tidak disebut)"}
Platform: ${project.meta?.platform ?? "(lihat PRD)"}
Halaman target: ${prototype.title}
page_key: ${prototype.pageKey}
Route: ${prototype.route || "(tidak disebut)"}
Ringkasan halaman: ${prototype.summary || "(lihat section Halaman & Alur UI pada PRD)"}
Viewport hint: ${viewportHint}
Mode: ${isIteration ? "ITERASI ULANG (revisi HTML sebelumnya)" : "GENERATE BARU"}
${instruction ? `Instruksi revisi dari user (WAJIB diterapkan):\n${instruction}` : ""}

${designBlock}

PRD terbaru (v${latest.versionNo}):
${latest.contentMd}
${isIteration ? `\nHTML sebelumnya (v${prototype.versionNo}) yang harus direvisi:\n${previousHtml}` : ""}

Keluarkan HANYA dokumen HTML5 self-contained untuk halaman "${prototype.title}".`;

  const cfg = getLlmConfig();
  let raw: string;
  try {
    raw = await llmComplete(cfg, prototypePrompt(project.outputLanguage), user, Math.min(cfg.maxTokens, 24000));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "LLM gagal menghasilkan prototype" },
      { status: 502 }
    );
  }

  const clean = stripPrototypeHtmlOutput(raw);
  if (!isValidPrototypeHtml(clean)) {
    return NextResponse.json(
      { error: "Output model bukan dokumen HTML5 yang memadai (terlalu pendek/invalid setelah sanitasi)" },
      { status: 502 }
    );
  }

  const now = Date.now();
  db.update(pagePrototypes)
    .set({
      htmlContent: clean,
      lastInstruction: instruction || null,
      versionNo: prototype.versionNo + 1,
      model: cfg.model,
      updatedAt: now,
    })
    .where(eq(pagePrototypes.id, prototype.id))
    .run();

  const row = db.select().from(pagePrototypes).where(eq(pagePrototypes.id, prototype.id)).get();
  return NextResponse.json({ prototype: row ? prototypeToJson(row) : null });
}
