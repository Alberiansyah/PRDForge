import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getLlmConfig, reasoningField } from "@/lib/llm";
import { saveVersion, latestVersion, revisePrompt } from "@/lib/generator";
import { normalizeKind, sectionCountFor, PrdKind } from "@/lib/prompts";

export const maxDuration = 600;

function docComplete(md: string, kind: PrdKind): boolean {
  const target = sectionCountFor(kind);
  const heads = Array.from(md.matchAll(/^##\s+(\d+)\./gm)).map((m) => Number(m[1]));
  if (heads.length < target) return false;
  const sorted = Array.from(new Set(heads)).sort((a, b) => a - b);
  return sorted.length >= target && sorted[0] === 1 && sorted[target - 1] === target;
}

/** Baca stream OpenAI-compatible → kumpulkan content + usage. */
async function pumpStream(
  upstream: Response,
  onDelta: (text: string) => void,
  onThinking?: (text: string) => void
): Promise<{ content: string; usage: { prompt_tokens?: number; completion_tokens?: number } | null }> {
  const dec = new TextDecoder();
  let buf = "";
  let content = "";
  let usage: { prompt_tokens?: number; completion_tokens?: number } | null = null;
  for await (const chunk of upstream.body as unknown as AsyncIterable<Uint8Array>) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") continue;
      try {
        const json = JSON.parse(payload);
        if (json.usage) usage = json.usage;
        const delta = json.choices?.[0]?.delta;
        if (delta?.reasoning_content) onThinking?.(delta.reasoning_content);
        if (delta?.content) {
          content += delta.content;
          onDelta(delta.content);
        }
      } catch {}
    }
  }
  return { content, usage };
}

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
        let result = await pumpStream(upstream as Response, (t) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "content", text: t })}\n\n`));
        }, thinkEvt);
        let content = result.content;
        let totalUsage = result.usage;

        let continuations = 0;
        while (!docComplete(content, kind) && continuations < 3 && content.trim().length > 0) {
          continuations++;
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "warn", message: `Dokumen revisi belum utuh — meminta lanjutan #${continuations}…` })}\n\n`)
          );
          const tail = content.slice(-1200);
          const contRes = await fetch(`${cfg.baseUrl}/chat/completions`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
            body: JSON.stringify({
              model: cfg.model,
              ...reasoningField(cfg),
              stream: true,
              max_tokens: cfg.maxTokens,
              messages: [
                { role: "system", content: system },
                { role: "user", content: user },
                { role: "assistant", content: tail },
                { role: "user", content: `Lanjutkan TEPAT dari titik output berhenti — jangan ulangi teks apa pun. Lanjutkan dokumen hingga section ${targetCount} selesai.` },
              ],
            }),
          }).catch((e) => e);
          if (contRes instanceof Error || !contRes.ok) break;
          result = await pumpStream(contRes as Response, (t) => {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "content", text: t })}\n\n`));
          }, thinkEvt);
          const add = result.content.replace(/^\s*\n+/, "");
          content = content.replace(/\s+$/, "") + "\n\n" + add;
          if (totalUsage && result.usage) {
            totalUsage = {
              prompt_tokens: (totalUsage.prompt_tokens ?? 0) + (result.usage.prompt_tokens ?? 0),
              completion_tokens: (totalUsage.completion_tokens ?? 0) + (result.usage.completion_tokens ?? 0),
            };
          } else if (result.usage) {
            totalUsage = result.usage;
          }
        }
        content = content.trim();
        if (!content) throw new Error("Model tidak menghasilkan dokumen");
        const saved = await saveVersion({
          projectId: project.id,
          contentMd: content,
          language: src.language,
          trigger: "revise",
          triggerDetail: `${answers.length} jawaban pertanyaan terbuka`,
          model: cfg.model,
          kind,
          promptTokens: totalUsage?.prompt_tokens ?? null,
          completionTokens: totalUsage?.completion_tokens ?? null,
        });
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "done", version_no: saved.versionNo, language: src.language, validations: saved.checks })}\n\n`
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
