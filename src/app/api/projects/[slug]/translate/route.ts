import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getLlmConfig, reasoningField } from "@/lib/llm";
import { saveVersion, latestVersion, translatePrompt } from "@/lib/generator";
import { normalizeKind, sectionCountFor, sectionsFor, PrdKind } from "@/lib/prompts";

export const maxDuration = 600;

function docComplete(md: string, kind: PrdKind): boolean {
  const target = sectionCountFor(kind);
  const heads = Array.from(md.matchAll(/^##\s+(\d+)\./gm)).map((m) => Number(m[1]));
  if (heads.length < target) return false;
  const sorted = Array.from(new Set(heads)).sort((a, b) => a - b);
  return sorted.length >= target && sorted[0] === 1 && sorted[target - 1] === target;
}

export async function POST(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return new Response(JSON.stringify({ error: "Proyek tidak ditemukan" }), { status: 404 });

  const body = await req.json().catch(() => ({}));
  const target = body.target_language === "en" ? "en" : "id";
  const src = await latestVersion(project.id);
  if (!src) return new Response(JSON.stringify({ error: "PRD sumber belum ada" }), { status: 400 });
  if (src.language === target) {
    return new Response(JSON.stringify({ error: `PRD aktif sudah berbahasa ${target}` }), { status: 400 });
  }

  const kind = normalizeKind(project.meta?.kind);
  const targetCount = sectionCountFor(kind);
  const targetHeads = sectionsFor(target, kind).map((s, i) => `## ${i + 1}. ${s}`).join("\n");
  const cfg = getLlmConfig();
  const sys = translatePrompt(kind);
  const userMsg = `Terjemahkan PRD berikut ke ${target === "en" ? "Bahasa Inggris" : "Bahasa Indonesia"}. Gunakan heading section persis seperti daftar berikut (nomor tetap 1–${targetCount}):\n${targetHeads}\n\n${src.contentMd}`;

  const upstream = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      ...reasoningField(cfg),
      stream: true,
      max_tokens: cfg.maxTokens,
      messages: [
        { role: "system", content: sys },
        { role: "user", content: userMsg },
      ],
    }),
  }).catch((e) => e);

  if (upstream instanceof Error || !upstream.ok) {
    const msg = upstream instanceof Error ? upstream.message : `LLM ${upstream.status}`;
    return new Response(JSON.stringify({ error: `Gagal translate: ${msg}` }), { status: 502 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let content = "";
      let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined;
      try {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "meta", model: cfg.model, effort: cfg.effort || "default", max_tokens: cfg.maxTokens })}\n\n`)
        );
        const pump = async (up: Response) => {
          const dec = new TextDecoder();
          let buf = "";
          let acc = "";
          for await (const chunk of up.body as unknown as AsyncIterable<Uint8Array>) {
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
                if (json.usage) usage = json.usage as { prompt_tokens?: number; completion_tokens?: number };
                const delta = json.choices?.[0]?.delta;
                if (delta?.reasoning_content) {
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking", text: delta.reasoning_content })}\n\n`));
                }
                if (delta?.content) {
                  acc += delta.content;
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "content", text: delta.content })}\n\n`));
                }
              } catch {}
            }
          }
          return acc;
        };
        content = await pump(upstream as Response);
        let continuations = 0;
        while (!docComplete(content, kind) && continuations < 3 && content.trim()) {
          continuations++;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "warn", message: `Terjemahan terpotong — lanjutan #${continuations}…` })}\n\n`));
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
                { role: "system", content: sys },
                { role: "user", content: userMsg },
                { role: "assistant", content: tail },
                { role: "user", content: `Lanjutkan TEPAT dari titik berhenti — jangan ulangi teks, jangan mulai dari awal. Lanjutkan hingga section ${targetCount} selesai.` },
              ],
            }),
          }).catch((e) => e);
          if (contRes instanceof Error || !contRes.ok) break;
          const add = (await pump(contRes as Response)).replace(/^\s*\n+/, "");
          content = content.replace(/\s+$/, "") + "\n\n" + add;
        }
        const saved = await saveVersion({
          projectId: project.id,
          contentMd: content,
          language: target,
          trigger: "translate",
          triggerDetail: `dari v${src.versionNo} (${src.language})`,
          model: cfg.model,
          kind,
          promptTokens: usage?.prompt_tokens ?? null,
          completionTokens: usage?.completion_tokens ?? null,
        });
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "done", version_no: saved.versionNo, language: target, validations: saved.checks })}\n\n`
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
