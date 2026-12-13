import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";
import { latestVersion } from "@/lib/generator";

export async function GET(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  const { searchParams } = new URL(req.url);
  const rawMode = searchParams.get("mode");
  const mode = rawMode === "commit" ? "commit" : rawMode === "tasks" ? "tasks" : "paste";
  const filename = searchParams.get("filename") === "PRD" ? "PRD.md" : `prd-${project.slug}.md`;

  const latest = await latestVersion(project.id);
  if (!latest) return NextResponse.json({ error: "PRD belum ada" }, { status: 404 });

  if (mode === "tasks") {
    const { generateTasksMd } = await import("@/lib/tasks");
    const tasksMd = generateTasksMd({
      projectName: project.name,
      slug: project.slug,
      versionNo: latest.versionNo,
      language: latest.language,
      prdMd: latest.contentMd,
    });
    return new Response(tasksMd, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="tasks-${project.slug}.md"`,
      },
    });
  }

  db.update(projects)
    .set(mode === "commit" ? { exportCountCommit: sql`${projects.exportCountCommit} + 1` } : { exportCountPaste: sql`${projects.exportCountPaste} + 1` })
    .where(eq(projects.id, project.id))
    .run();

  if (mode === "paste") {
    return NextResponse.json({ content_md: latest.contentMd, language: latest.language, version_no: latest.versionNo });
  }

  const date = new Date(latest.createdAt).toISOString().slice(0, 10);
  const frontmatter = [
    "---",
    `name: ${project.name}`,
    `slug: ${project.slug}`,
    `version: ${latest.versionNo}`,
    `date: ${date}`,
    `language: ${latest.language}`,
    `status: ${project.status}`,
    `model: ${latest.model ?? "-"}`,
    "---",
    "",
  ].join("\n");
  return new Response(frontmatter + latest.contentMd, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
