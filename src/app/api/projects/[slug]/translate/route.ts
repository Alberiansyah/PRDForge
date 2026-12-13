import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getLlmConfig, reasoningField } from "@/lib/llm";
import { saveVersion, latestVersion, translatePrompt } from "@/lib/generator";
import { normalizeKind, sectionCountFor, sectionsFor } from "@/lib/prompts";
import { autoContinueDoc, formatChecks, pumpStream } from "@/lib/sse";

export const maxDuration = 600;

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
      try {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "meta", model: cfg.model, effort: cfg.effort || "default", max_tokens: cfg.maxTokens })}\n\n`)
        );
        const initial = await pumpStream(
          upstream as Response,
          (t) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "content", text: t })}\n\n`)),
          (m) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "warn", message: m })}\n\n`)),
          (t) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking", text: t })}\n\n`))
        );

        const cont = await autoContinueDoc({
          initial,
          kind,
          system: sys,
          userPrompt: userMsg,
          initialCfg: cfg,
          controller,
          encoder,
          label: "Terjemahan",
        });
        const content = cont.content.trim();
        if (!content) throw new Error("Model tidak menghasilkan terjemahan");
        const saved = await saveVersion({
          projectId: project.id,
          contentMd: content,
          language: target,
          trigger: "translate",
          triggerDetail: `dari v${src.versionNo} (${src.language})`,
          model: cont.cfg.model,
          kind,
          promptTokens: cont.usage?.prompt_tokens ?? null,
          completionTokens: cont.usage?.completion_tokens ?? null,
        });
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "done", version_no: saved.versionNo, language: target, validations: formatChecks(saved.checks) })}\n\n`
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
