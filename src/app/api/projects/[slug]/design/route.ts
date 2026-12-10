import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getLlmConfig, llmComplete } from "@/lib/llm";
import { designPrompt } from "@/lib/prompts";
import { latestVersion } from "@/lib/generator";

export const maxDuration = 300;

/**
 * Generate DESIGN.md untuk proyek — token visual + aturan anti-slop,
 * konteksnya ide produk + PRD terbaru (kalau sudah ada).
 */
export async function POST(_req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const latest = await latestVersion(project.id);
  if (!latest) {
    return NextResponse.json(
      { error: "Generate PRD dulu — DESIGN.md disusun dari PRD agar keputusan visualnya relevan." },
      { status: 400 }
    );
  }

  const cfg = getLlmConfig();
  const user = `Nama produk: ${project.name}
Target user: ${project.meta?.targetUser ?? "(tidak disebut)"}
Ide produk:
${project.ideaRaw}

PRD terbaru (v${latest.versionNo}):
${latest.contentMd}

Hasilkan dokumen DESIGN.md lengkap sesuai instruksi system.`;

  let md: string;
  try {
    md = await llmComplete(cfg, designPrompt(project.outputLanguage), user, 4096);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "LLM gagal" },
      { status: 502 }
    );
  }
  md = md.trim();
  if (!md || md.length < 200) {
    return NextResponse.json({ error: "Model tidak menghasilkan DESIGN.md yang layak" }, { status: 502 });
  }

  db.update(projects)
    .set({ designMd: md, designMdModel: cfg.model, designMdAt: Date.now(), updatedAt: Date.now() })
    .where(eq(projects.id, project.id))
    .run();

  return NextResponse.json({
    design_md: md,
    model: cfg.model,
    generated_at: Date.now(),
  });
}

/** GET: ambil DESIGN.md tersimpan (tanpa generate); ?download=1 → sebagai file. */
export async function GET(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  if (new URL(req.url).searchParams.get("download") === "1") {
    if (!project.designMd?.trim()) return NextResponse.json({ error: "DESIGN.md belum digenerate" }, { status: 404 });
    return new Response(project.designMd, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="DESIGN-${project.slug}.md"`,
      },
    });
  }
  return NextResponse.json({
    design_md: project.designMd,
    model: project.designMdModel,
    generated_at: project.designMdAt,
  });
}
