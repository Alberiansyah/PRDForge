import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clarifications, projects } from "@/lib/db/schema";
import { eq, asc } from "drizzle-orm";

export async function POST() {
  return NextResponse.json({ error: "Gunakan /clarifications/generate" }, { status: 405 });
}

export async function PUT(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const answers: { order_no: number; answer: string | null }[] = Array.isArray(body.answers) ? body.answers : [];
  const rows = db.select().from(clarifications).where(eq(clarifications.projectId, project.id)).all();
  let saved = 0;
  for (const a of answers) {
    const orderNo = Number(a.order_no);
    if (!Number.isInteger(orderNo)) continue;
    const row = rows.find((c) => c.orderNo === orderNo);
    if (!row) continue;
    db.update(clarifications)
      .set({
        answer: a.answer === null || a.answer === "" ? null : String(a.answer),
        answeredAt: a.answer ? Date.now() : null,
      })
      .where(eq(clarifications.id, row.id))
      .run();
    saved++;
  }
  db.update(projects).set({ status: "klarifikasi", updatedAt: Date.now() }).where(eq(projects.id, project.id)).run();
  return NextResponse.json({ saved, project_status: "klarifikasi" });
}

export async function GET(_req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  const rows = db
    .select()
    .from(clarifications)
    .where(eq(clarifications.projectId, project.id))
    .orderBy(asc(clarifications.orderNo))
    .all();
  return NextResponse.json({
    items: rows.map((r) => ({
      order_no: r.orderNo,
      question: r.question,
      context_note: r.contextNote,
      type: r.type,
      options: r.options ?? [],
      answer: r.answer,
      answered_at: r.answeredAt,
    })),
  });
}
