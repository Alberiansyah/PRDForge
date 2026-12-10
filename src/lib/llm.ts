import "server-only";
import { db } from "@/lib/db";
import { settings } from "@/lib/db/schema";
import { decrypt } from "@/lib/crypto";
import { eq } from "drizzle-orm";

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** reasoning_effort untuk model reasoning: "" = default model, atau low|medium|high */
  effort: string;
  /** max_tokens untuk respons streaming — dari Settings, default DEFAULT_MAX_TOKENS */
  maxTokens: number;
}

/** Default max_tokens streaming: 175k dalam kelipatan biner (175 × 1024). */
export const DEFAULT_MAX_TOKENS = 179200;

export function getLlmConfig(): LlmConfig {
  const rows = db.select().from(settings).where(eq(settings.id, 1)).all();
  const s = rows[0];
  const envKey = process.env.LLM_API_KEY ?? "";
  const envBase = (process.env.LLM_BASE_URL ?? "http://localhost:20128/v1").replace(/\/+$/, "");
  const envModel = process.env.LLM_MODEL ?? "cmd/deepseek/deepseek-v4.1-flash";
  let storedKey = "";
  if (s?.apiKeyEncrypted) {
    try {
      storedKey = decrypt(s.apiKeyEncrypted);
    } catch {
      storedKey = "";
    }
  }
  return {
    baseUrl: s?.baseUrl?.trim() ? s.baseUrl.trim().replace(/\/+$/, "") : envBase,
    apiKey: storedKey || envKey,
    model: s?.model?.trim() || envModel,
    effort: s?.reasoningEffort || "",
    maxTokens: normalizeMaxTokens(s?.maxTokens),
  };
}

/** Batasi max_tokens ke rentang aman; null/undefined/invalid = default DEFAULT_MAX_TOKENS. */
function normalizeMaxTokens(v: unknown): number {
  if (v === null || v === undefined || v === "") return DEFAULT_MAX_TOKENS;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return DEFAULT_MAX_TOKENS;
  return Math.min(200000, Math.max(1024, Math.round(n)));
}

/** Field reasoning_effort untuk body chat/completions — kosong = tidak dikirim (model pakai defaultnya). */
export function reasoningField(cfg: LlmConfig): Record<string, string> {
  return cfg.effort ? { reasoning_effort: cfg.effort } : {};
}

/** Satu panggilan non-streaming (dipakai klarifikasi & test koneksi). */
export async function llmComplete(cfg: LlmConfig, system: string, user: string, maxTokens: number): Promise<string> {
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, ...reasoningField(cfg), max_tokens: maxTokens, messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ] }),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`LLM ${res.status} ${res.statusText}: ${text.slice(0, 300)}`);
  }
  const data = await res.json();
  const choice = data.choices?.[0];
  // Model reasoning bisa habis di thinking sebelum menulis JSON — kalau terpotong (finish_reason=length), ulangi sekali
  if (choice?.finish_reason === "length") {
    const retry = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({ model: cfg.model, ...reasoningField(cfg), max_tokens: maxTokens * 4, messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ] }),
      signal: AbortSignal.timeout(180000),
    });
    if (retry.ok) {
      const rdata = await retry.json();
      return rdata.choices?.[0]?.message?.content ?? "";
    }
  }
  return choice?.message?.content ?? "";
}
