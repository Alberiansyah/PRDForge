import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clarifications, projects } from "@/lib/db/schema";
import { uuid } from "@/lib/crypto";
import { eq } from "drizzle-orm";
import { getLlmConfig, llmComplete } from "@/lib/llm";
import { clarifyPrompt } from "@/lib/prompts";
import { normalizeQ } from "@/lib/normalize";

export async function POST(_req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  // hapus klarifikasi lama (regenerasi)
  db.delete(clarifications).where(eq(clarifications.projectId, project.id)).run();

  const cfg = getLlmConfig();
  const raw = await llmComplete(
    cfg,
    clarifyPrompt(project.outputLanguage),
    `Ide produk:\n\n${project.ideaRaw}\n\nHasilkan 5 pertanyaan klarifikasi sebagai array JSON.`,
    2048
  );
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end <= start) {
    return NextResponse.json({ error: "Model tidak mengembalikan JSON pertanyaan" }, { status: 502 });
  }
  let arr: { question?: unknown; type?: unknown; context_note?: unknown; options?: unknown }[];
  try {
    arr = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return NextResponse.json({ error: "JSON pertanyaan tidak valid" }, { status: 502 });
  }
  const qs = arr
    .filter((x) => x && typeof x.question === "string" && x.question.trim())
    .slice(0, 5);
  if (!qs.length) return NextResponse.json({ error: "Model tidak menghasilkan pertanyaan" }, { status: 502 });

  const saved = qs.map((x, i) => {
    const id = uuid();
    const { type, options } = normalizeQ(x);
    const row = {
      id,
      projectId: project.id,
      orderNo: i + 1,
      question: String(x.question).trim(),
      contextNote: typeof x.context_note === "string" ? x.context_note : null,
      type,
      options,
    };
    db.insert(clarifications).values(row).run();
    return {
      order_no: i + 1,
      question: row.question,
      context_note: row.contextNote,
      type,
      options,
    };
  });

  db.update(projects).set({ status: "klarifikasi", updatedAt: Date.now() }).where(eq(projects.id, project.id)).run();
  return NextResponse.json({ questions: saved });
}
