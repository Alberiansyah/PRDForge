import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getLlmConfig, reasoningField } from "@/lib/llm";
import { saveVersion, latestVersion, revisePrompt } from "@/lib/generator";
import { normalizeKind, sectionCountFor } from "@/lib/prompts";
import { autoContinueDoc, formatChecks, pumpStream } from "@/lib/sse";

export const maxDuration = 600;

export async function POST(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return new Response(JSON.stringify({ error: "Proyek tidak ditemukan" }), { status: 404 });

  const body = await req.json().catch(() => ({}));
  const answers = Array.isArray(body.answers) ? body.answers : [];
  const qa = answers
    .map((a: { no?: number; question?: string; answer?: string }, i: number) => {
      const q = String(a.question ?? "").trim();
      const ans = String(a.answer ?? "").trim() || "(kosong — putuskan sendiri dengan asumsi paling aman dan tandai [asumsi])";
      return `${i + 1}. Pertanyaan: ${q}\n   Jawaban user: ${ans}`;
    })
    .join("\n");
  if (!qa) return new Response(JSON.stringify({ error: "answers wajib diisi" }), { status: 400 });

  const src = await latestVersion(project.id);
  if (!src) return new Response(JSON.stringify({ error: "PRD belum ada — jalankan generate dulu" }), { status: 400 });

  const kind = normalizeKind(project.meta?.kind);
  const targetCount = sectionCountFor(kind);
  const cfg = getLlmConfig();
  const system = revisePrompt(src.language, kind);
  const user = `PRD saat ini:\n\n${src.contentMd}\n\nJawaban user untuk Pertanyaan Terbuka:\n${qa}\n\nRevisi PRD: terapkan setiap jawaban ke SEMUA section terdampak (scope, fitur, data, API, UI, milestone, review flags), dan konvergensikan section ${targetCount}.`;

  const encoder = new TextEncoder();
  const upstream = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, ...reasoningField(cfg), stream: true, max_tokens: cfg.maxTokens, messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ] }),
  }).catch((e) => e);

  if (upstream instanceof Error || !upstream.ok) {
    const msg = upstream instanceof Error ? upstream.message : `LLM ${upstream.status}`;
    return new Response(JSON.stringify({ error: `Gagal revisi: ${msg}` }), { status: 502 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      try {
        const thinkEvt = (t: string) =>
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking", text: t })}\n\n`));
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "meta", model: cfg.model, effort: cfg.effort || "default", max_tokens: cfg.maxTokens })}\n\n`)
        );
        const initial = await pumpStream(
          upstream as Response,
          (t) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "content", text: t })}\n\n`)),
          (m) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "warn", message: m })}\n\n`)),
          thinkEvt
        );

        const cont = await autoContinueDoc({
          initial,
          kind,
          system,
          userPrompt: user,
          initialCfg: cfg,
          controller,
          encoder,
          label: "Dokumen revisi",
        });
        const content = cont.content.trim();
        if (!content) throw new Error("Model tidak menghasilkan dokumen");
        const saved = await saveVersion({
          projectId: project.id,
          contentMd: content,
          language: src.language,
          trigger: "revise",
          triggerDetail: `${answers.length} jawaban pertanyaan terbuka`,
          model: cont.cfg.model,
          kind,
          promptTokens: cont.usage?.prompt_tokens ?? null,
          completionTokens: cont.usage?.completion_tokens ?? null,
        });
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "done", version_no: saved.versionNo, language: src.language, validations: formatChecks(saved.checks) })}\n\n`
          )
        );
      } catch (err) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "error", message: err instanceof Error ? err.message : String(err) })}\n\n`));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform" },
  });
}
