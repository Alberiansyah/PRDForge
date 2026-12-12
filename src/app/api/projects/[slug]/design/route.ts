import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getLlmConfig, llmComplete } from "@/lib/llm";
import { designPrompt, normalizeKind } from "@/lib/prompts";
import { latestVersion } from "@/lib/generator";
import { validateDesignMd } from "@/lib/validate";

export const maxDuration = 300;

/**
 * Generate DESIGN.md untuk proyek — arsitektur visual, token, screen blueprint, & aturan anti-slop.
 * Jika ini proyek feature/change dan induk punya DESIGN.md, selaraskan dengan induk.
 */
export async function POST(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const latest = await latestVersion(project.id);
  if (!latest) {
    return NextResponse.json(
      { error: "Generate PRD dulu — DESIGN.md disusun dari PRD agar keputusan visual & blueprint layarnya relevan." },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const preset = typeof body.preset === "string" ? body.preset : project.meta?.designPreset ?? "auto";
  if (typeof body.preset === "string" && body.preset !== project.meta?.designPreset) {
    db.update(projects)
      .set({ meta: { ...(project.meta ?? {}), designPreset: body.preset }, updatedAt: Date.now() })
      .where(eq(projects.id, project.id))
      .run();
  }

  const kind = normalizeKind(project.meta?.kind);
  const parentProj = project.sourceProjectId
    ? db.select().from(projects).where(eq(projects.id, project.sourceProjectId)).get()
    : null;
  const parentDesignCtx =
    kind !== "new" && parentProj?.designMd?.trim()
      ? `\n\nDESIGN.md Produk Induk (${parentProj.name}) — selaraskan token, tipografi, & pola shell:\n${parentProj.designMd.trim()}`
      : "";

  const cfg = getLlmConfig();
  const user = `Nama produk: ${project.name}
Jenis PRD: ${kind}
Target user: ${project.meta?.targetUser ?? "(tidak disebut)"}
Platform: ${project.meta?.platform ?? "(lihat PRD)"}
Ide / cakupan:
${project.ideaRaw}${parentDesignCtx}

PRD terbaru (v${latest.versionNo}):
${latest.contentMd}

Hasilkan dokumen DESIGN.md lengkap 8 section sesuai instruksi system.`;

  let md: string;
  try {
    md = await llmComplete(cfg, designPrompt(project.outputLanguage, preset), user, Math.min(cfg.maxTokens, 12288));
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

  const now = Date.now();
  db.update(projects)
    .set({ designMd: md, designMdModel: cfg.model, designMdAt: now, updatedAt: now })
    .where(eq(projects.id, project.id))
    .run();

  return NextResponse.json({
    design_md: md,
    model: cfg.model,
    generated_at: now,
    validations: validateDesignMd(md),
  });
}

/** PUT: simpan edit manual DESIGN.md dari workspace. */
export async function PUT(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const md = String(body.design_md ?? "").trim();
  if (!md) return NextResponse.json({ error: "design_md kosong" }, { status: 400 });

  const now = Date.now();
  db.update(projects)
    .set({ designMd: md, updatedAt: now })
    .where(eq(projects.id, project.id))
    .run();

  return NextResponse.json({
    design_md: md,
    saved_at: now,
    validations: validateDesignMd(md),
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
  const parentProj = project.sourceProjectId
    ? db.select({ name: projects.name, designMd: projects.designMd }).from(projects).where(eq(projects.id, project.sourceProjectId)).get()
    : null;
  return NextResponse.json({
    design_md: project.designMd,
    model: project.designMdModel,
    generated_at: project.designMdAt,
    validations: project.designMd ? validateDesignMd(project.designMd) : [],
    parent_design_available: Boolean(parentProj?.designMd?.trim()),
    parent_project_name: parentProj?.name ?? null,
  });
}
