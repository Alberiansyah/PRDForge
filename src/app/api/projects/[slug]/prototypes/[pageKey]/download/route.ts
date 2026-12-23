import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects, pagePrototypes } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { isValidPageKey } from "@/lib/prototype";

/** GET: unduh file prototype-<slug>-<pageKey>.html */
export async function GET(_req: NextRequest, ctx: { params: { slug: string; pageKey: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const pageKey = ctx.params.pageKey;
  if (!isValidPageKey(pageKey)) return NextResponse.json({ error: "page_key tidak valid" }, { status: 400 });

  const prototype = db
    .select()
    .from(pagePrototypes)
    .where(and(eq(pagePrototypes.projectId, project.id), eq(pagePrototypes.pageKey, pageKey)))
    .get();
  if (!prototype) return NextResponse.json({ error: "Halaman prototype tidak ditemukan" }, { status: 404 });
  if (!prototype.htmlContent?.trim()) {
    return NextResponse.json({ error: "HTML prototype belum digenerate untuk halaman ini" }, { status: 404 });
  }

  const filename = `prototype-${project.slug}-${prototype.pageKey}.html`;
  return new Response(prototype.htmlContent, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
