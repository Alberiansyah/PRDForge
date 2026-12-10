import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { projects, clarifications, settings } from "@/lib/db/schema";
import { eq, asc } from "drizzle-orm";
import { getLlmConfig, reasoningField } from "@/lib/llm";
import { masterPromptFor, saveVersion, latestVersion } from "@/lib/generator";
import { changePromptFor } from "@/lib/prompts";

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

  let cfg = getLlmConfig();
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

  const isChange = project.meta?.kind === "change";
  const mp = isChange ? changePromptFor(lang) : masterPromptFor(lang, setting?.masterPromptOverride);
  const system = mp;
  // kontrak repo: dari proyek ini sendiri, atau dari proyek sumber bila ini clone
  let contractNote = project.meta?.contractNote?.trim() ?? "";
  if (!contractNote && project.sourceProjectId) {
    const srcMeta = db.select({ meta: projects.meta }).from(projects).where(eq(projects.id, project.sourceProjectId)).get();
    contractNote = srcMeta?.meta?.contractNote?.trim() ?? "";
  }
  const user = isChange
    ? `Perubahan yang diinginkan:\n\n${project.ideaRaw}${qa ? `\n\nJawaban klarifikasi:\n${qa}` : ""}\n\nTulis PRD perubahan sesuai struktur wajib — ringkas, relatif terhadap produk yang sudah jadi.${contractNote ? `\n\n===== KONTRAK REPO (patuhi; klasifikasi review flags terhadap kontrak ini) =====\n\n${contractNote}` : ""}`
    : `Ide produk:\n\n${project.ideaRaw}${project.meta?.targetUser ? `\n\nTarget pengguna: ${project.meta.targetUser}` : ""}${project.meta?.platform ? `\nPlatform: ${project.meta.platform}` : ""}${qa ? `\n\nJawaban klarifikasi:\n${qa}` : ""}${cloneRef}\n\nBuat PRD lengkap sesuai struktur wajib.${contractNote ? `\n\n===== KONTRAK WAJIB (keputusan yang HARUS dipatuhi dan disertakan dalam PRD hasil — verifikasi semua poin ini terjawab di section yang relevan) =====\n\n${contractNote}` : ""}`;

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
    return new Response(JSON.stringify({ error: `Gagal generate: ${msg}` }), { status: 502 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const encoder2 = encoder;
      try {
        // kirim info konfigurasi efektif ke UI (tampil live di status bar)
        const meta = { type: "meta", model: cfg.model, effort: cfg.effort || "default", max_tokens: cfg.maxTokens };
        controller.enqueue(encoder2.encode(`data: ${JSON.stringify(meta)}\n\n`));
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

        // auto-continue (PRD produk penuh saja — PRD perubahan ringkas, cukup 1 pass):
        // dokumen belum utuh (cut / koneksi putus) → minta lanjutan, dengan retry
        let continuations = 0;
        while (!isChange && !docComplete(content) && continuations < 3 && content.trim().length > 0) {
          continuations++;
          const cutReason = result.finish === "length" ? "output dipotong (max_tokens)" : "koneksi upstream terputus tanpa tanda selesai";
          controller.enqueue(
            encoder2.encode(`data: ${JSON.stringify({ type: "warn", message: `Dokumen belum utuh (${cutReason}) — meminta lanjutan #${continuations}…` })}\n\n`)
          );
          const tail = content.slice(-4000);
          // baca ulang settings: perubahan max_tokens/effort/model di tengah streaming
          // berlaku pada segmen auto-continue berikutnya (live)
          const cfgNow = getLlmConfig();
          const changed = cfgNow.model !== cfg.model || cfgNow.effort !== cfg.effort || cfgNow.maxTokens !== cfg.maxTokens;
          if (changed) {
            cfg = cfgNow;
            controller.enqueue(
              encoder2.encode(`data: ${JSON.stringify({ type: "meta", model: cfgNow.model, effort: cfgNow.effort || "default", max_tokens: cfgNow.maxTokens })}\n\n`)
            );
          }
          // retry lanjutan 2x (koneksi putus / gateway error sementara)
          let contRes: Response | null = null;
          let contErr = "";
          for (let attempt = 1; attempt <= 2; attempt++) {
            if (attempt > 1) {
              controller.enqueue(
                encoder2.encode(`data: ${JSON.stringify({ type: "warn", message: `Permintaan lanjutan gagal (${contErr}) — mencoba ulang (percobaan 2/2)…` })}\n\n`)
              );
              await new Promise((r) => setTimeout(r, 1500));
            }
            const attemptRes = await fetch(`${cfgNow.baseUrl}/chat/completions`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfgNow.apiKey}` },
              body: JSON.stringify({
                model: cfgNow.model,
                ...reasoningField(cfgNow),
                stream: true,
                max_tokens: cfgNow.maxTokens,
                messages: [
                  { role: "system", content: system },
                  {
                    role: "user",
                    content:
                      `${user}\n\n---\nKita sedang menulis PRD di atas, tetapi respons terputus di tengah. ` +
                      `Berikut bagian akhir yang sudah tertulis (jangan diulang, jangan diringkas ulang):\n\n<snip>\n${tail}\n</snip>\n\n` +
                      `Tugas kamu: tulis KELANJUTAN langsung dari titik teks di <snip> berhenti — mulai dari kata/ kalimat terakhir yang terpotong, ` +
                      `tanpa pengantar ("Baik", "Berikut"), tanpa mengulang bagian apa pun, dan selesaikan hingga section 15 berakhir lengkap.`,
                  },
                ],
              }),
            }).catch((e) => (e instanceof Error ? e : new Error(String(e))));
            if (attemptRes instanceof Error) { contErr = attemptRes.message; continue; }
            if (!attemptRes.ok) {
              const txt = await attemptRes.text().catch(() => "");
              contErr = `LLM ${attemptRes.status}: ${txt.slice(0, 160)}`;
              continue;
            }
            contRes = attemptRes;
            break;
          }
          if (!contRes) {
            controller.enqueue(
              encoder2.encode(`data: ${JSON.stringify({ type: "error", message: `Lanjutan #${continuations} gagal 2x: ${contErr}. PRD sejauh ini tetap tersimpan — jalankan generate ulang atau regenerasi section yang hilang.` })}\n\n`)
            );
            break;
          }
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
        if (!isChange && !docComplete(content)) {
          controller.enqueue(encoder2.encode(`data: ${JSON.stringify({ type: "error", message: "Dokumen masih belum utuh setelah 3 lanjutan — PRD tersimpan sejauh ini (draft). Jalankan generate ulang, atau pakai 'Regen Section' untuk bagian yang hilang." })}\n\n`));
        }
        content = content.trim();
        // validasi: PRD perubahan pakai check khusus struktur ringkas
        const srcName = project.sourceProjectId
          ? db.select().from(projects).where(eq(projects.id, project.sourceProjectId)).get()?.name
          : null;
        let checks;
        if (isChange) {
          const { validateChangePrd } = await import("@/lib/validate");
          checks = validateChangePrd(content, lang, srcName);
        } else {
          const { validatePrd } = await import("@/lib/validate");
          checks = validatePrd(content, lang, srcName);
        }
        const saved = await saveVersion({
          projectId: project.id,
          contentMd: content,
          language: lang,
          trigger: project.sourceProjectId ? "clone_adapt" : "generate",
          model: cfg.model,
          masterPromptSnapshot: system,
          promptTokens: totalUsage?.prompt_tokens ?? null,
          completionTokens: totalUsage?.completion_tokens ?? null,
          sourceProjectName: srcName,
          checks,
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
