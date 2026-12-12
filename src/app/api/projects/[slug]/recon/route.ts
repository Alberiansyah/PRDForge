import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { reconRepo } from "@/lib/recon";

export const maxDuration = 600;

export async function POST(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  if (!body.repo_path || typeof body.repo_path !== "string") {
    return NextResponse.json({ error: "repo_path wajib diisi" }, { status: 400 });
  }

  try {
    const result = await reconRepo(body.repo_path, project.ideaRaw);
    const at = Date.now();
    db.update(projects)
      .set({
        repoPath: result.source,
        repoContextMd: result.pack,
        repoContextAt: at,
        repoContextStats: result.stats,
        updatedAt: at,
      })
      .where(eq(projects.id, project.id))
      .run();
    return NextResponse.json({
      repo_path: result.source,
      files: result.selectedFiles,
      stats: result.stats,
      at,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}
