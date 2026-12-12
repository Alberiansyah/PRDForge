import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { projects, clarifications, settings } from "@/lib/db/schema";
import { eq, asc } from "drizzle-orm";
import { getLlmConfig, reasoningField } from "@/lib/llm";
import { masterPromptFor, saveVersion, latestVersion } from "@/lib/generator";
import { changePromptFor, featurePromptFor, normalizeKind, sectionCountFor, PrdKind } from "@/lib/prompts";
import { validateByKind } from "@/lib/validate";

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

/** Apakah dokumen PRD utuh sesuai jumlah section kind-nya (15 new, 11 feature, 9 change)? */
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
  const useClarifications = body.use_clarifications !== false;

  let cfg = getLlmConfig();
  const lang = project.outputLanguage;
  const kind = normalizeKind(project.meta?.kind);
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

  // parent / clone referensi
  const srcProj = project.sourceProjectId
    ? db.select().from(projects).where(eq(projects.id, project.sourceProjectId)).get()
    : null;
  let cloneRef = "";
  let parentContext = "";
  if (srcProj) {
    const srcLatest = await latestVersion(srcProj.id);
    if (srcLatest) {
      if (kind === "new") {
        const opts = project.cloneOptions ?? {};
        const kept = [];
        if (opts.structure !== false) kept.push("struktur section & pola penulisan");
        if (opts.stack !== false) kept.push("pilihan tech stack");
        if (opts.apiPatterns !== false) kept.push("pola API & struktur data");
        if (opts.criteriaStyle !== false) kept.push("gaya acceptance criteria");
        cloneRef = `\n\nPRD proyek referensi (warisi HANYA pola berikut: ${kept.join(", ") || "tidak ada"}; semua konten spesifik seperti nama proyek, fitur, dan entitas dari PRD referensi TIDAK boleh dibawa — sesuaikan semuanya dengan ide baru):\n\n${srcLatest.contentMd}`;
      } else {
        const prdSlice = srcLatest.contentMd.length > 45000 ? srcLatest.contentMd.slice(0, 45000) + "\n\n… (terpotong)" : srcLatest.contentMd;
        parentContext = `\n\n===== KONTEKS PRODUK INDUK (${srcProj.name}) — fitur/perubahan ini HARUS menyatu dengan sistem, tabel, API, & UI berikut =====\n\n${prdSlice}`;
        if (srcProj.designMd?.trim()) {
          parentContext += `\n\n===== DESIGN.md PRODUK INDUK (ikuti gaya UI/komponen/token ini) =====\n\n${srcProj.designMd.trim()}`;
        }
      }
    }
  }

  const system =
    kind === "change"
      ? changePromptFor(lang)
      : kind === "feature"
        ? featurePromptFor(lang)
        : masterPromptFor(lang, setting?.masterPromptOverride);

  // kontrak repo: dari proyek ini sendiri, atau dari proyek sumber bila ini clone/feature/change
  let contractNote = project.meta?.contractNote?.trim() ?? "";
  if (!contractNote && srcProj?.meta?.contractNote) {
    contractNote = srcProj.meta.contractNote.trim();
  }

  // konteks repo aktual (hasil recon) — dari proyek ini sendiri, atau dari proyek sumber
  let repoContext = project.repoContextMd?.trim() ?? "";
  if (!repoContext && srcProj?.repoContextMd) repoContext = srcProj.repoContextMd.trim();
  if (repoContext.length > 60000) repoContext = repoContext.slice(0, 60000) + "\n\n… (terpotong)";

  const metaHints = [
    project.meta?.targetUser ? `Target pengguna: ${project.meta.targetUser}` : "",
    project.meta?.platform ? `Platform: ${project.meta.platform}` : "",
    project.meta?.designPreset && project.meta.designPreset !== "auto" ? `Arah visual UI: ${project.meta.designPreset}` : "",
  ].filter(Boolean).join("\n");

  const repoCtxBlock = repoContext
    ? `\n\n===== KONTEKS REPO AKTUAL (hasil recon otomatis — kondisi sistem yang SEBENARNYA saat ini; utamakan ini di atas asumsi/dokumen lama) =====\n\n${repoContext}`
    : "";

  const user =
    kind === "change"
      ? `Perubahan yang diinginkan:\n\n${project.ideaRaw}${qa ? `\n\nJawaban klarifikasi:\n${qa}` : ""}${parentContext}${repoCtxBlock}\n\nTulis PRD perubahan sesuai struktur wajib 9 section — ringkas, relatif terhadap produk yang sudah jadi.${contractNote ? `\n\n===== KONTRAK REPO (patuhi; klasifikasi review flags terhadap kontrak ini) =====\n\n${contractNote}` : ""}`
      : kind === "feature"
        ? `Fitur / modul baru yang ingin ditambahkan ke produk existing:\n\n${project.ideaRaw}${metaHints ? `\n\n${metaHints}` : ""}${qa ? `\n\nJawaban klarifikasi:\n${qa}` : ""}${parentContext}${repoCtxBlock}\n\nTulis PRD penambahan fitur/modul baru sesuai struktur wajib 11 section — selaraskan skema data, API, UI, dan aturan "Wajib Tidak Berubah" dengan produk induk.${contractNote ? `\n\n===== KONTRAK REPO (patuhi penuh & klasifikasikan review flags terhadap kontrak ini) =====\n\n${contractNote}` : ""}`
        : `Ide produk:\n\n${project.ideaRaw}${metaHints ? `\n\n${metaHints}` : ""}${qa ? `\n\nJawaban klarifikasi:\n${qa}` : ""}${cloneRef}${repoCtxBlock}\n\nBuat PRD lengkap sesuai struktur wajib 15 section.${contractNote ? `\n\n===== KONTRAK WAJIB (keputusan yang HARUS dipatuhi dan disertakan dalam PRD hasil — verifikasi semua poin ini terjawab di section yang relevan) =====\n\n${contractNote}` : ""}`;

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

  const targetCount = sectionCountFor(kind);
  const stream = new ReadableStream({
    async start(controller) {
      const encoder2 = encoder;
      try {
        const meta = { type: "meta", model: cfg.model, effort: cfg.effort || "default", max_tokens: cfg.maxTokens };
        controller.enqueue(encoder2.encode(`data: ${JSON.stringify(meta)}\n\n`));
        const thinkEvt = (t: string) =>
          controller.enqueue(encoder2.encode(`data: ${JSON.stringify({ type: "thinking", text: t })}\n\n`));
        let result = await pumpStream(upstream as Response, (t) => {
          controller.enqueue(encoder2.encode(`data: ${JSON.stringify({ type: "content", text: t })}\n\n`));
        }, (m) => {
          controller.enqueue(encoder2.encode(`data: ${JSON.stringify({ type: "warn", message: m })}\n\n`));
        }, thinkEvt);
        let content = result.content;
        let totalUsage = result.usage;

        // auto-continue untuk semua mode bila respons terpotong sebelum section terakhir
        let continuations = 0;
        while (!docComplete(content, kind) && continuations < 3 && content.trim().length > 0) {
          continuations++;
          const cutReason = result.finish === "length" ? "output dipotong (max_tokens)" : "koneksi upstream terputus tanpa tanda selesai";
          controller.enqueue(
            encoder2.encode(`data: ${JSON.stringify({ type: "warn", message: `Dokumen belum utuh (${cutReason}) — meminta lanjutan #${continuations}…` })}\n\n`)
          );
          const tail = content.slice(-4000);
          const cfgNow = getLlmConfig();
          const changed = cfgNow.model !== cfg.model || cfgNow.effort !== cfg.effort || cfgNow.maxTokens !== cfg.maxTokens;
          if (changed) {
            cfg = cfgNow;
            controller.enqueue(
              encoder2.encode(`data: ${JSON.stringify({ type: "meta", model: cfgNow.model, effort: cfgNow.effort || "default", max_tokens: cfgNow.maxTokens })}\n\n`)
            );
          }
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
                      `Tugas kamu: tulis KELANJUTAN langsung dari titik teks di <snip> berhenti — mulai dari kata/kalimat terakhir yang terpotong, ` +
                      `tanpa pengantar ("Baik", "Berikut"), tanpa mengulang bagian apa pun, dan selesaikan hingga section ${targetCount} berakhir lengkap.`,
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
        if (!docComplete(content, kind)) {
          controller.enqueue(encoder2.encode(`data: ${JSON.stringify({ type: "error", message: "Dokumen masih belum utuh setelah 3 lanjutan — PRD tersimpan sejauh ini (draft). Jalankan generate ulang, atau pakai 'Regen Section' untuk bagian yang hilang." })}\n\n`));
        }
        content = content.trim();
        const srcName = kind === "new" && srcProj ? srcProj.name : null;
        const checks = validateByKind(content, lang, kind, srcName);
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
          kind,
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
