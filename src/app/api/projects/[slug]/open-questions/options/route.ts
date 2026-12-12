import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getLlmConfig, llmComplete } from "@/lib/llm";
import { openOptionsPrompt } from "@/lib/prompts";
import { normalizeQ } from "@/lib/normalize";
import { latestVersion } from "@/lib/generator";

/** Ubah pertanyaan mentah section 15 → pertanyaan bertipe + opsi + rekomendasi (pola sama dengan klarifikasi). */
export async function POST(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const questions = (Array.isArray(body.questions) ? body.questions : [])
    .map((q: unknown, i: number) => {
      const text = typeof q === "string" ? q.trim() : typeof (q as { text?: unknown })?.text === "string" ? (q as { text: string }).text.trim() : "";
      return { no: i + 1, text };
    })
    .filter((q: { no: number; text: string }) => q.text);
  if (!questions.length) return NextResponse.json({ error: "questions wajib diisi" }, { status: 400 });

  const src = await latestVersion(project.id);
  const cfg = getLlmConfig();
  const qa = questions.map((q: { no: number; text: string }) => `${q.no}. ${q.text}`).join("\n");
  const context = src ? `Konteks: PRD produk berikut.\n\n${src.contentMd.slice(0, 12000)}\n\n` : "";
  const system = openOptionsPrompt(project.outputLanguage);
  const user = `${context}Pertanyaan terbuka dari PRD:\n${qa}\n\nHasilkan opsi jawaban sebagai array JSON.`;
  const raw = await llmComplete(cfg, system, user, 4096);
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end <= start) {
    return NextResponse.json({ error: "Model tidak mengembalikan JSON opsi" }, { status: 502 });
  }
  const sliced = raw.slice(start, end + 1);
  let arr: { no?: unknown; type?: unknown; context_note?: unknown; options?: unknown }[];
  try {
    arr = JSON.parse(sliced);
  } catch {
    // JSON rusak/terpotong → minta ulang ke model dengan konteks error (maks 2×) sebelum menyerah
    const fixed = await retryWithFeedback(cfg, system, user, sliced);
    if (!fixed) {
      return NextResponse.json({ error: "JSON opsi tidak valid" }, { status: 502 });
    }
    try {
      arr = JSON.parse(fixed);
    } catch {
      return NextResponse.json({ error: "JSON opsi tidak valid" }, { status: 502 });
    }
  }

  // pasangkan hasil ke pertanyaan input berdasarkan "no" (fallback: urutan)
  const items = questions.map((q: { no: number; text: string }, i: number) => {
    const found = arr.find((x) => Number(x.no) === q.no) ?? arr[i];
    if (!found) return { no: q.no, question: q.text, type: "text" as const, context_note: null, options: [] };
    const { type, options } = normalizeQ(found);
    return {
      no: q.no,
      question: q.text,
      type,
      context_note: typeof found.context_note === "string" ? found.context_note : null,
      options,
    };
  });
  return NextResponse.json({ items });
}

/** Panggil ulang LLM dengan konteks error — maks 2 percobaan tambahan sebelum fallback manual. */
async function retryWithFeedback(cfg: ReturnType<typeof getLlmConfig>, system: string, user: string, badRaw: string): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await llmComplete(
      cfg,
      system,
      `${user}\n\nPercobaan sebelumnya BUKAN array JSON yang valid (${badRaw.slice(0, 200)}…). Keluarkan HANYA array JSON sesuai format — tanpa teks lain, tanpa pembungkus.`,
      4096
    );
    const s = raw.indexOf("[");
    const e = raw.lastIndexOf("]");
    if (s >= 0 && e > s) {
      try {
        JSON.parse(raw.slice(s, e + 1));
        return raw.slice(s, e + 1);
      } catch {}
    }
  }
  return "";
}
