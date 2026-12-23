import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects, pagePrototypes } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { PROTOTYPE_MAX_CHARS, isValidPageKey, prototypeToJson, sanitizePrototypeHtml } from "@/lib/prototype";

function findProject(slug: string) {
  return db.select().from(projects).where(eq(projects.slug, slug)).get() ?? null;
}

function findPrototype(projectId: string, pageKey: string) {
  return (
    db
      .select()
      .from(pagePrototypes)
      .where(and(eq(pagePrototypes.projectId, projectId), eq(pagePrototypes.pageKey, pageKey)))
      .get() ?? null
  );
}

/** PUT: simpan edit manual HTML untuk pageKey. */
export async function PUT(req: NextRequest, ctx: { params: { slug: string; pageKey: string } }) {
  const project = findProject(ctx.params.slug);
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const pageKey = ctx.params.pageKey;
  if (!isValidPageKey(pageKey)) return NextResponse.json({ error: "page_key tidak valid" }, { status: 400 });

  const prototype = findPrototype(project.id, pageKey);
  if (!prototype) return NextResponse.json({ error: "Halaman prototype tidak ditemukan" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const raw = String(body.html_content ?? body.htmlContent ?? "");
  if (!raw.trim()) return NextResponse.json({ error: "html_content kosong" }, { status: 400 });
  if (raw.length > PROTOTYPE_MAX_CHARS) {
    return NextResponse.json({ error: `html_content melebihi batas ${PROTOTYPE_MAX_CHARS} karakter` }, { status: 400 });
  }

  const clean = sanitizePrototypeHtml(raw);
  if (!clean.trim()) return NextResponse.json({ error: "html_content kosong setelah sanitasi" }, { status: 400 });

  const now = Date.now();
  db.update(pagePrototypes)
    .set({
      htmlContent: clean,
      lastInstruction: null,
      versionNo: Math.max(1, prototype.versionNo + 1),
      model: null,
      updatedAt: now,
    })
    .where(eq(pagePrototypes.id, prototype.id))
    .run();

  const row = db.select().from(pagePrototypes).where(eq(pagePrototypes.id, prototype.id)).get();
  return NextResponse.json({ prototype: row ? prototypeToJson(row) : null });
}

/** DELETE: hapus 1 halaman prototype. */
export async function DELETE(_req: NextRequest, ctx: { params: { slug: string; pageKey: string } }) {
  const project = findProject(ctx.params.slug);
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const pageKey = ctx.params.pageKey;
  if (!isValidPageKey(pageKey)) return NextResponse.json({ error: "page_key tidak valid" }, { status: 400 });

  const prototype = findPrototype(project.id, pageKey);
  if (!prototype) return NextResponse.json({ error: "Halaman prototype tidak ditemukan" }, { status: 404 });

  db.delete(pagePrototypes).where(eq(pagePrototypes.id, prototype.id)).run();
  return NextResponse.json({ deleted: true, page_key: pageKey });
}
