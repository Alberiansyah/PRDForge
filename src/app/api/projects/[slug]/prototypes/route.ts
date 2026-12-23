import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects, pagePrototypes } from "@/lib/db/schema";
import { eq, asc } from "drizzle-orm";
import { uuid } from "@/lib/crypto";
import { prototypeToJson, slugifyPageKey } from "@/lib/prototype";

function findProject(slug: string) {
  return db.select().from(projects).where(eq(projects.slug, slug)).get() ?? null;
}

function listRows(projectId: string) {
  return db
    .select()
    .from(pagePrototypes)
    .where(eq(pagePrototypes.projectId, projectId))
    .orderBy(asc(pagePrototypes.createdAt))
    .all();
}

/** GET: daftar seluruh halaman & HTML prototype milik proyek. */
export async function GET(_req: NextRequest, ctx: { params: { slug: string } }) {
  const project = findProject(ctx.params.slug);
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  return NextResponse.json({ prototypes: listRows(project.id).map(prototypeToJson) });
}

/** POST: tambah halaman kustom manual ke proyek. */
export async function POST(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = findProject(ctx.params.slug);
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const title = String(body.title ?? "").trim().slice(0, 120);
  if (!title) return NextResponse.json({ error: "title wajib diisi" }, { status: 400 });

  const pageKey = slugifyPageKey(title);
  const dup = db
    .select({ pageKey: pagePrototypes.pageKey })
    .from(pagePrototypes)
    .where(eq(pagePrototypes.projectId, project.id))
    .all()
    .some((r) => r.pageKey === pageKey);
  if (dup) {
    return NextResponse.json({ error: `page_key "${pageKey}" sudah ada di proyek ini` }, { status: 409 });
  }

  const routeRaw = String(body.route ?? "").trim().slice(0, 160);
  const route = routeRaw ? (routeRaw.startsWith("/") ? routeRaw : `/${routeRaw}`) : "";
  const summary = String(body.notes ?? body.summary ?? "").trim().slice(0, 500);
  const now = Date.now();
  const id = uuid();
  db.insert(pagePrototypes)
    .values({
      id,
      projectId: project.id,
      pageKey,
      title,
      route,
      summary,
      htmlContent: "",
      lastInstruction: null,
      versionNo: 0,
      model: null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const row = db.select().from(pagePrototypes).where(eq(pagePrototypes.id, id)).get();
  return NextResponse.json({ prototype: row ? prototypeToJson(row) : null }, { status: 201 });
}
