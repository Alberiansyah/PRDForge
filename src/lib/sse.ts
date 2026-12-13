import { getLlmConfig, reasoningField, type LlmConfig } from "@/lib/llm";
import { sectionCountFor, type PrdKind } from "@/lib/prompts";
import type { Check } from "@/lib/validate";

export interface StreamUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
}

export interface PumpResult {
  content: string;
  usage: StreamUsage | null;
  finish: string | null;
}

/** Baca stream OpenAI-compatible → kumpulkan content + usage + finish_reason. */
export async function pumpStream(
  upstream: Response,
  onDelta: (text: string) => void,
  onWarn?: (msg: string) => void,
  onThinking?: (text: string) => void
): Promise<PumpResult> {
  const dec = new TextDecoder();
  let buf = "";
  let content = "";
  let usage: StreamUsage | null = null;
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
export function docComplete(md: string, kind: PrdKind): boolean {
  const target = sectionCountFor(kind);
  const heads = Array.from(md.matchAll(/^##\s+(\d+)\./gm)).map((m) => Number(m[1]));
  if (heads.length < target) return false;
  const sorted = Array.from(new Set(heads)).sort((a, b) => a - b);
  return sorted.length >= target && sorted[0] === 1 && sorted[target - 1] === target;
}

/** Normalisasi format hasil validasi agar seragam antara REST GET, PUT, dan SSE done. */
export function formatChecks(checks: Check[]) {
  return checks.map((c) => ({
    check_key: c.key,
    status: c.status,
    detail: c.detail,
  }));
}

export function mergeUsage(a: StreamUsage | null, b: StreamUsage | null): StreamUsage | null {
  if (a && b) {
    return {
      prompt_tokens: (a.prompt_tokens ?? 0) + (b.prompt_tokens ?? 0),
      completion_tokens: (a.completion_tokens ?? 0) + (b.completion_tokens ?? 0),
    };
  }
  return a ?? b ?? null;
}

/**
 * Auto-continue bersama untuk generate/revise/translate bila respons terpotong sebelum section terakhir.
 * Mendukung retry 2x per lanjutan & live-reload config dari Settings.
 */
export async function autoContinueDoc(opts: {
  initial: PumpResult;
  kind: PrdKind;
  system: string;
  userPrompt: string;
  initialCfg: LlmConfig;
  controller: ReadableStreamDefaultController<Uint8Array>;
  encoder: TextEncoder;
  label?: string;
}): Promise<{ content: string; usage: StreamUsage | null; cfg: LlmConfig }> {
  const { kind, system, userPrompt, controller, encoder } = opts;
  const targetCount = sectionCountFor(kind);
  const label = opts.label ?? "Dokumen";
  let cfg = opts.initialCfg;
  let content = opts.initial.content;
  let totalUsage = opts.initial.usage;
  let lastFinish = opts.initial.finish;

  const send = (obj: Record<string, unknown>) =>
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));

  let continuations = 0;
  while (!docComplete(content, kind) && continuations < 3 && content.trim().length > 0) {
    continuations++;
    const cutReason = lastFinish === "length" ? "output dipotong (max_tokens)" : "koneksi upstream terputus tanpa tanda selesai";
    send({ type: "warn", message: `${label} belum utuh (${cutReason}) — meminta lanjutan #${continuations}…` });

    const tail = content.slice(-4000);
    const cfgNow = getLlmConfig();
    if (cfgNow.model !== cfg.model || cfgNow.effort !== cfg.effort || cfgNow.maxTokens !== cfg.maxTokens) {
      cfg = cfgNow;
      send({ type: "meta", model: cfgNow.model, effort: cfgNow.effort || "default", max_tokens: cfgNow.maxTokens });
    }

    let contRes: Response | null = null;
    let contErr = "";
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (attempt > 1) {
        send({ type: "warn", message: `Permintaan lanjutan gagal (${contErr}) — mencoba ulang (percobaan 2/2)…` });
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
                `${userPrompt}\n\n---\nKita sedang menyusun dokumen di atas, tetapi respons terputus di tengah. ` +
                `Berikut bagian akhir yang sudah tertulis (jangan diulang, jangan diringkas ulang):\n\n<snip>\n${tail}\n</snip>\n\n` +
                `Tugas kamu: tulis KELANJUTAN langsung dari titik teks di <snip> berhenti — mulai dari kata/kalimat terakhir yang terpotong, ` +
                `tanpa pengantar ("Baik", "Berikut"), tanpa mengulang bagian apa pun, dan selesaikan hingga section ${targetCount} berakhir lengkap.`,
            },
          ],
        }),
      }).catch((e) => (e instanceof Error ? e : new Error(String(e))));
      if (attemptRes instanceof Error) {
        contErr = attemptRes.message;
        continue;
      }
      if (!attemptRes.ok) {
        const txt = await attemptRes.text().catch(() => "");
        contErr = `LLM ${attemptRes.status}: ${txt.slice(0, 160)}`;
        continue;
      }
      contRes = attemptRes;
      break;
    }

    if (!contRes) {
      send({
        type: "error",
        message: `Lanjutan #${continuations} gagal 2x: ${contErr}. Hasil sejauh ini tetap tersimpan.`,
      });
      break;
    }

    const res = await pumpStream(
      contRes,
      (t) => send({ type: "content", text: t }),
      undefined,
      (t) => send({ type: "thinking", text: t })
    );
    lastFinish = res.finish;
    const add = res.content.replace(/^\s*\n+/, "");
    content = content.replace(/\s+$/, "") + "\n\n" + add;
    totalUsage = mergeUsage(totalUsage, res.usage);
  }

  if (!docComplete(content, kind)) {
    send({
      type: "error",
      message: `${label} masih belum utuh setelah ${continuations} lanjutan — tersimpan sebagai draft. Jalankan ulang atau pakai 'Regen Section' untuk bagian yang hilang.`,
    });
  }

  return { content, usage: totalUsage, cfg };
}
