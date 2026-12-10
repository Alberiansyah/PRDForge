import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { agentPrompt } from "@/lib/prompts";
import { latestVersion } from "@/lib/generator";
import { eq } from "drizzle-orm";

/**
 * Prompt implementasi siap-copy untuk agentic coding AI:
 * aturan anti-slop + DESIGN.md (jika ada) + PRD terbaru.
 * Komposisi murni — tidak memanggil LLM.
 */
export async function GET(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const latest = await latestVersion(project.id);
  if (!latest) {
    return NextResponse.json({ error: "PRD belum ada — generate PRD dulu." }, { status: 400 });
  }

  const url = new URL(req.url);
  const embed = url.searchParams.get("embed") !== "0";
  const prompt = agentPrompt({
    prd: latest.contentMd,
    designMd: project.designMd,
    projectName: project.name,
    embed,
    prdFile: url.searchParams.get("prd_file") ?? "docs/PRD.md",
  });

  // mode=raw → kirim sebagai teks biasa (untuk download); default → JSON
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
    has_design_md: Boolean(project.designMd),
    prd_version: latest.versionNo,
    char_count: prompt.length,
  });
}
