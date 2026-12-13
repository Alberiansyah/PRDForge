import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { agentPrompt, normalizeKind } from "@/lib/prompts";
import { latestVersion } from "@/lib/generator";
import { eq } from "drizzle-orm";

/**
 * Prompt implementasi siap-copy untuk agentic coding AI:
 * aturan anti-slop + DESIGN.md (proyek ini atau fallback induk) + PRD terbaru.
 * Komposisi murni — tidak memanggil LLM.
 */
export async function GET(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const latest = await latestVersion(project.id);
  if (!latest) {
    return NextResponse.json({ error: "PRD belum ada — generate PRD dulu." }, { status: 400 });
  }

  const kind = normalizeKind(project.meta?.kind);
  const parentProj =
    kind !== "new" && project.sourceProjectId
      ? db.select({ name: projects.name, designMd: projects.designMd }).from(projects).where(eq(projects.id, project.sourceProjectId)).get()
      : null;

  const url = new URL(req.url);
  const embed = url.searchParams.get("embed") !== "0";
  const prompt = agentPrompt({
    prd: latest.contentMd,
    designMd: project.designMd,
    parentDesignMd: parentProj?.designMd ?? null,
    parentProjectName: parentProj?.name ?? null,
    kind,
    projectName: project.name,
    stackHint: url.searchParams.get("stack_hint") ?? project.meta?.platform ?? null,
    embed,
    prdFile: url.searchParams.get("prd_file") ?? "docs/PRD.md",
  });

  if (url.searchParams.get("mode") === "raw") {
    return new NextResponse(prompt, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="agent-prompt-${project.slug}.txt"`,
      },
    });
  }

  return NextResponse.json({
    prompt,
    has_design_md: Boolean(project.designMd || parentProj?.designMd),
    inherited_design: !project.designMd && Boolean(parentProj?.designMd),
    prd_version: latest.versionNo,
    char_count: prompt.length,
  });
}
