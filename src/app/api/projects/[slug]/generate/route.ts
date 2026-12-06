import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { projects, clarifications, settings } from "@/lib/db/schema";
import { eq, asc } from "drizzle-orm";
import { getLlmConfig } from "@/lib/llm";
import { masterPromptFor, saveVersion, latestVersion } from "@/lib/generator";

export const maxDuration = 600;

/** Baca stream OpenAI-compatible → kumpulkan content + usage + finish_reason. Panggil onDelta per token. */
async function pumpStream(
  upstream: Response,
  onDelta: (text: string) => void,
  onWarn?: (msg: string) => void,
  onThinking?: (text: string) => void
): Promise<{ content: string; usage: { prompt_tokens?: number; completion_tokens?: number } | null; finish: string | null }> {
  const dec = new TextDecoder();
  let buf = "";
  let content = "";
  let usage: { prompt_tokens?: number; completion_tokens?: number } | null = null;
  let finish: string | null = null;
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
        const f = json.choices?.[0]?.finish_reason;
        if (f) finish = f;
        if (f && f !== "stop") onWarn?.(`finish_reason: ${f}`);
      } catch {}
    }
  }
  return { content, usage, finish };
}

/** Apakah dokumen PRD utuh? (15 heading bernomor 1..15 terdeteksi) */
function docComplete(md: string): boolean {
  const heads = Array.from(md.matchAll(/^##\s+(\d+)\./gm)).map((m) => Number(m[1]));
  if (heads.length < 15) return false;
  const sorted = Array.from(new Set(heads)).sort((a, b) => a - b);
  return sorted.length >= 15 && sorted[0] === 1 && sorted[14] === 15;
}


export async function POST(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return new Response(JSON.stringify({ error: "Proyek tidak ditemukan" }), { status: 404 });

  const body = await req.json().catch(() => ({}));
  const useClarifications = body.use_clarifications !== false;

  const cfg = getLlmConfig();
  const lang = project.outputLanguage;
  const setting = db.select().from(settings).all()[0];

  // context: ide + jawaban klarifikasi
  const clars = db
    .select()
    .from(clarifications)
    .where(eq(clarifications.projectId, project.id))
    .orderBy(asc(clarifications.orderNo))
    .all();
  const qa = useClarifications && clars.length
    ? clars
        .map(
          (c, i) =>
            `${i + 1}. ${c.question}\n   Jawaban user: ${c.answer?.trim() || "(kosong — beri asumsi masuk akal dan tandai [asumsi])"}`
        )
        .join("\n")
    : null;

  // clone referensi
  let cloneRef = "";
  if (project.sourceProjectId) {
    const srcLatest = await latestVersion(project.sourceProjectId);
    if (srcLatest) {
      const opts = project.cloneOptions ?? {};
      const kept = [];
      if (opts.structure !== false) kept.push("struktur section & pola penulisan");
      if (opts.stack !== false) kept.push("pilihan tech stack");
      if (opts.apiPatterns !== false) kept.push("pola API & struktur data");
      if (opts.criteriaStyle !== false) kept.push("gaya acceptance criteria");
      cloneRef = `\n\nPRD proyek referensi (warisi HANYA pola berikut: ${kept.join(", ") || "tidak ada"}; semua konten spesifik seperti nama proyek, fitur, dan entitas dari PRD referensi TIDAK boleh dibawa — sesuaikan semuanya dengan ide baru):\n\n${srcLatest.contentMd}`;
    }
  }

  const mp = masterPromptFor(lang, setting?.masterPromptOverride);
  const system = mp;
  const user = `Ide produk:\n\n${project.ideaRaw}${project.meta?.targetUser ? `\n\nTarget pengguna: ${project.meta.targetUser}` : ""}${project.meta?.platform ? `\nPlatform: ${project.meta.platform}` : ""}${qa ? `\n\nJawaban klarifikasi:\n${qa}` : ""}${cloneRef}\n\nBuat PRD lengkap sesuai struktur wajib.`;

  const encoder = new TextEncoder();
  const upstream = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, stream: true, max_tokens: 65536, messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ] }),
  }).catch((e) => e);

  if (upstream instanceof Error || !upstream.ok) {
    const msg = upstream instanceof Error ? upstream.message : `LLM ${upstream.status}`;
    return new Response(JSON.stringify({ error: `Gagal generate: ${msg}` }), { status: 502 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const encoder2 = encoder;
      try {
        // putaran 1: generate penuh
        const thinkEvt = (t: string) =>
          controller.enqueue(encoder2.encode(`data: ${JSON.stringify({ type: "thinking", text: t })}\n\n`));
        let result = await pumpStream(upstream as Response, (t) => {
          controller.enqueue(encoder2.encode(`data: ${JSON.stringify({ type: "content", text: t })}\n\n`));
        }, (m) => {
          controller.enqueue(encoder2.encode(`data: ${JSON.stringify({ type: "warn", message: m })}\n\n`));
        }, thinkEvt);
        let content = result.content;
        let totalUsage = result.usage;

        // auto-continue: dokumen belum utuh (gateway memotong di ~13-21k token) → minta lanjutan
        let continuations = 0;
        while (!docComplete(content) && continuations < 3 && content.trim().length > 0) {
          continuations++;
          controller.enqueue(
            encoder2.encode(`data: ${JSON.stringify({ type: "warn", message: `Dokumen belum utuh (gateway memotong) — meminta lanjutan #${continuations}…` })}\n\n`)
          );
          const tail = content.slice(-1200);
          const contRes = await fetch(`${cfg.baseUrl}/chat/completions`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
            body: JSON.stringify({
              model: cfg.model,
              stream: true,
              max_tokens: 65536,
              messages: [
                { role: "system", content: system },
                { role: "user", content: user },
                { role: "assistant", content: tail },
                {
                  role: "user",
                  content:
                    "Lanjutkan TEPAT dari titik output berhenti — jangan ulangi teks apa pun, jangan mulai dari awal, jangan tambah komentar. Lanjutkan dokumen hingga section 15 selesai.",
                },
              ],
            }),
          }).catch((e) => e);
          if (contRes instanceof Error || !contRes.ok) break;
          result = await pumpStream(contRes as Response, (t) => {
            controller.enqueue(encoder2.encode(`data: ${JSON.stringify({ type: "content", text: t })}\n\n`));
          }, undefined, thinkEvt);
          // sambungkan: buang whitespace awal dan sambung dengan newline bila perlu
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
        if (!docComplete(content)) {
          controller.enqueue(encoder2.encode(`data: ${JSON.stringify({ type: "warn", message: "Dokumen masih belum utuh setelah lanjutan — jalankan regenerasi section yang hilang." })}\n\n`));
        }
        content = content.trim();
        const saved = await saveVersion({
          projectId: project.id,
          contentMd: content,
          language: lang,
          trigger: project.sourceProjectId ? "clone_adapt" : "generate",
          model: cfg.model,
          masterPromptSnapshot: system,
          promptTokens: totalUsage?.prompt_tokens ?? null,
          completionTokens: totalUsage?.completion_tokens ?? null,
          sourceProjectName: project.sourceProjectId
            ? db.select().from(projects).where(eq(projects.id, project.sourceProjectId)).get()?.name
            : null,
        });
        if (content.trim() && project.status !== "final") {
          db.update(projects).set({ status: "draft", updatedAt: Date.now() }).where(eq(projects.id, project.id)).run();
        }
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "done", version_no: saved.versionNo, language: lang, validations: saved.checks, prompt_tokens: totalUsage?.prompt_tokens ?? null, completion_tokens: totalUsage?.completion_tokens ?? null })}\n\n`
          )
        );
      } catch (err) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "error", message: err instanceof Error ? err.message : String(err) })}\n\n`));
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
