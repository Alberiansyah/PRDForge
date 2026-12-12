import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getLlmConfig, reasoningField } from "@/lib/llm";
import { saveVersion, latestVersion, sectionRegenPrompt } from "@/lib/generator";

export const maxDuration = 600;

export async function POST(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return new Response(JSON.stringify({ error: "Proyek tidak ditemukan" }), { status: 404 });

  const body = await req.json().catch(() => ({}));
  const sectionHeading = String(body.section_heading ?? "").trim();
  const instruction = String(body.instruction ?? "").trim();
  if (!sectionHeading || !instruction) {
    return new Response(JSON.stringify({ error: "section_heading dan instruction wajib" }), { status: 400 });
  }
  const src = await latestVersion(project.id);
  if (!src) return new Response(JSON.stringify({ error: "PRD belum ada" }), { status: 400 });

  const cfg = getLlmConfig();
  const upstream = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      ...reasoningField(cfg),
      stream: true,
      max_tokens: Math.min(cfg.maxTokens, 16384),
      messages: [
        { role: "system", content: sectionRegenPrompt(src.language) },
        {
          role: "user",
          content: `PRD saat ini:\n\n${src.contentMd}\n\nSection yang diregenerasi: "${sectionHeading}"\nInstruksi user: ${instruction}\n\nKeluarkan isi baru section tersebut saja (tanpa heading).`,
        },
      ],
    }),
  }).catch((e) => e);

  if (upstream instanceof Error || !upstream.ok) {
    const msg = upstream instanceof Error ? upstream.message : `LLM ${upstream.status}`;
    return new Response(JSON.stringify({ error: `Gagal regenerate: ${msg}` }), { status: 502 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const dec = new TextDecoder();
      let buf = "";
      let content = "";
      let usage: { prompt_tokens?: number; completion_tokens?: number } | null = null;
      try {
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
              if (delta?.reasoning_content) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking", text: delta.reasoning_content })}\n\n`));
              }
              if (delta?.content) {
                content += delta.content;
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "content", text: delta.content })}\n\n`));
              }
            } catch {}
          }
        }
        // ganti hanya section terpilih di dokumen
        const lines = src.contentMd.split("\n");
        const secIdx = lines.findIndex((l) => l.startsWith("## ") && l.toLowerCase().includes(sectionHeading.toLowerCase().split(/[(&]/)[0].trim()));
        if (secIdx === -1) throw new Error(`Section "${sectionHeading}" tidak ditemukan di PRD aktif`);
        let end = lines.length;
        for (let i = secIdx + 1; i < lines.length; i++) {
          if (/^#{1,2}\s/.test(lines[i])) {
            end = i;
            break;
          }
        }
        const number = lines[secIdx].match(/^##\s+(\d+)\./)?.[1] ?? "";
        const newSection = [`## ${number}. ${sectionHeading}`, "", content.trim(), ""];
        const before = lines.slice(0, secIdx);
        const after = lines.slice(end);
        const newMd = [...before, ...newSection, ...after].join("\n");
        const saved = await saveVersion({
          projectId: project.id,
          contentMd: newMd,
          language: src.language,
          trigger: "regenerate_section",
          triggerDetail: sectionHeading,
          model: cfg.model,
          promptTokens: usage?.prompt_tokens ?? null,
          completionTokens: usage?.completion_tokens ?? null,
        });
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "done", version_no: saved.versionNo, changed_section: sectionHeading, validations: saved.checks })}\n\n`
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
