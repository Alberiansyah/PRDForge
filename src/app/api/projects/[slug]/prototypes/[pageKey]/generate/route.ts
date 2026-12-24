import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects, pagePrototypes } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { getLlmConfig, reasoningField } from "@/lib/llm";
import { latestVersion } from "@/lib/generator";
import { normalizeKind, prototypePrompt } from "@/lib/prompts";
import { mergeUsage, pumpStream } from "@/lib/sse";
import {
  FALLBACK_DESIGN_CONTEXT,
  isValidPageKey,
  isValidPrototypeHtml,
  prototypeToJson,
  stripPrototypeHtmlOutput,
} from "@/lib/prototype";

export const maxDuration = 600;

/** POST (SSE): generate baru atau iterasi ulang HTML/CSS prototype untuk pageKey. */
export async function POST(req: NextRequest, ctx: { params: { slug: string; pageKey: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const pageKey = ctx.params.pageKey;
  if (!isValidPageKey(pageKey)) return NextResponse.json({ error: "page_key tidak valid" }, { status: 400 });

  const latest = await latestVersion(project.id);
  if (!latest) {
    return NextResponse.json({ error: "PRD belum ada — generate PRD dulu sebelum membuat prototype." }, { status: 400 });
  }

  const prototype = db
    .select()
    .from(pagePrototypes)
    .where(and(eq(pagePrototypes.projectId, project.id), eq(pagePrototypes.pageKey, pageKey)))
    .get();
  if (!prototype) return NextResponse.json({ error: "Halaman prototype tidak ditemukan" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const instruction = typeof body.instruction === "string" ? body.instruction.trim().slice(0, 2000) : "";
  const viewportHint = body.viewport_hint === "mobile" || body.viewport_hint === "desktop" ? body.viewport_hint : "desktop";

  const kind = normalizeKind(project.meta?.kind);
  const parentProj =
    project.sourceProjectId && kind !== "new"
      ? db.select({ designMd: projects.designMd, name: projects.name }).from(projects).where(eq(projects.id, project.sourceProjectId)).get()
      : null;
  const designContext =
    project.designMd?.trim() ||
    parentProj?.designMd?.trim() ||
    "";
  const designBlock = designContext
    ? `DESIGN.md (sumber kebenaran visual — wajib diikuti):\n${designContext}`
    : FALLBACK_DESIGN_CONTEXT;

  const previousHtml = prototype.htmlContent?.trim() ?? "";
  const isIteration = previousHtml.length > 0;

  const user = `Nama produk: ${project.name}
Jenis PRD: ${kind}
Target user: ${project.meta?.targetUser ?? "(tidak disebut)"}
Platform: ${project.meta?.platform ?? "(lihat PRD)"}
Halaman target: ${prototype.title}
page_key: ${prototype.pageKey}
Route: ${prototype.route || "(tidak disebut)"}
Ringkasan halaman: ${prototype.summary || "(lihat section Halaman & Alur UI pada PRD)"}
Viewport hint: ${viewportHint}
Mode: ${isIteration ? "ITERASI ULANG (revisi HTML sebelumnya)" : "GENERATE BARU"}
${instruction ? `Instruksi revisi dari user (WAJIB diterapkan):\n${instruction}` : ""}

${designBlock}

PRD terbaru (v${latest.versionNo}):
${latest.contentMd}
${isIteration ? `\nHTML sebelumnya (v${prototype.versionNo}) yang harus direvisi:\n${previousHtml}` : ""}

Keluarkan HANYA dokumen HTML5 self-contained untuk halaman "${prototype.title}".`;

  const cfg = getLlmConfig();
  const maxTokens = Math.min(cfg.maxTokens, 64000);
  const encoder = new TextEncoder();

  const system = prototypePrompt(project.outputLanguage);

  const upstream = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, ...reasoningField(cfg), stream: true, max_tokens: maxTokens, messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ] }),
  }).catch((e) => e);

  if (upstream instanceof Error || !upstream.ok) {
    const msg = upstream instanceof Error ? upstream.message : `LLM ${upstream.status}`;
    return NextResponse.json({ error: `LLM gagal menghasilkan prototype: ${msg}` }, { status: 502 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: Record<string, unknown>) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      try {
        send({ type: "meta", model: cfg.model, effort: cfg.effort || "default", max_tokens: maxTokens });
        const res = await pumpStream(
          upstream as Response,
          (t) => send({ type: "content", text: t }),
          (m) => send({ type: "warn", message: m }),
          (t) => send({ type: "thinking", text: t })
        );

        let content = res.content;
        let finish = res.finish;
        let usage = res.usage;

        // Auto-continue khusus HTML: output dimulai seperti HTML tetapi terpotong sebelum </html>
        const startedHtml = /<(!doctype|html)\b/i.test(content);
        let continuations = 0;
        while (startedHtml && !isValidPrototypeHtml(stripPrototypeHtmlOutput(content)) && continuations < 2) {
          continuations++;
          const cutReason = finish === "length" ? "output terpotong (max_tokens)" : "stream upstream terputus tanpa tanda selesai";
          send({ type: "warn", message: `HTML belum lengkap (${cutReason}) — meminta lanjutan #${continuations}…` });

          const tail = content.slice(-3000);
          const contRes = await fetch(`${cfg.baseUrl}/chat/completions`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
            body: JSON.stringify({
              model: cfg.model,
              ...reasoningField(cfg),
              stream: true,
              max_tokens: maxTokens,
              messages: [
                { role: "system", content: system },
                {
                  role: "user",
                  content:
                    `Kita sedang menulis dokumen HTML5 self-contained. Respons terpotong di tengah. ` +
                    `Berikut bagian akhir yang sudah tertulis (jangan diulang, jangan diringkas ulang):\n\n<snip>\n${tail}\n</snip>\n\n` +
                    `Tugas kamu: tulis KELANJUTAN langsung dari titik HTML di <snip> berhenti — lanjutkan markup persis dari karakter terakhir ` +
                    `tanpa pengantar dan tanpa mengulang bagian apa pun, lalu selesaikan hingga </html> lengkap. Keluarkan HANYA kelanjutan HTML-nya.`,
                },
              ],
            }),
          }).catch((e) => e);
          if (contRes instanceof Error || !contRes.ok) {
            const msg = contRes instanceof Error ? contRes.message : `LLM ${contRes.status}`;
            send({ type: "error", message: `Lanjutan #${continuations} gagal: ${msg}. HTML sejauh ini tidak tersimpan.` });
            controller.close();
            return;
          }
          const cont = await pumpStream(
            contRes as Response,
            (t) => send({ type: "content", text: t }),
            (m) => send({ type: "warn", message: m }),
            (t) => send({ type: "thinking", text: t })
          );
          usage = mergeUsage(usage, cont.usage);
          finish = cont.finish;
          content += cont.content.replace(/^\s+/, "");
        }

        if (!content.trim()) {
          send({ type: "error", message: "Model tidak menghasilkan HTML apa pun (hanya reasoning / kosong). Jalankan ulang generate." });
          controller.close();
          return;
        }

        const clean = stripPrototypeHtmlOutput(content);
        if (!isValidPrototypeHtml(clean)) {
          const diag = [
            `${clean.length} char`,
            /<html\b/i.test(clean) ? "ada <html>" : "tanpa <html>",
            /<\/html>/i.test(clean) ? "ada </html>" : "tanpa </html>",
            finish ? `finish_reason: ${finish}` : "finish_reason: null",
          ].join(", ");
          send({
            type: "error",
            message: `Output model bukan dokumen HTML5 yang memadai (${diag}). Coba ulangi atau kecilkan cakupan instruksi.`,
          });
        } else {
          const now = Date.now();
          db.update(pagePrototypes)
            .set({
              htmlContent: clean,
              lastInstruction: instruction || null,
              versionNo: prototype.versionNo + 1,
              model: cfg.model,
              updatedAt: now,
            })
            .where(eq(pagePrototypes.id, prototype.id))
            .run();
          const row = db.select().from(pagePrototypes).where(eq(pagePrototypes.id, prototype.id)).get();
          send({
            type: "done",
            prototype: row ? prototypeToJson(row) : null,
            prompt_tokens: usage?.prompt_tokens ?? null,
            completion_tokens: usage?.completion_tokens ?? null,
          });
        }
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : String(err) });
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
