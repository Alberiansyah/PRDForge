import "server-only";
import { db } from "@/lib/db";
import { settings } from "@/lib/db/schema";
import { decrypt } from "@/lib/crypto";
import { eq } from "drizzle-orm";

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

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
  };
}

/** Satu panggilan non-streaming (dipakai klarifikasi & test koneksi). */
export async function llmComplete(cfg: LlmConfig, system: string, user: string, maxTokens: number): Promise<string> {
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, messages: [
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
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens * 4, messages: [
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
