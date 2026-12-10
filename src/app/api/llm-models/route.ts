import { NextResponse } from "next/server";
import { getLlmConfig } from "@/lib/llm";

export const dynamic = "force-dynamic";

/**
 * Daftar model dari gateway LLM (GET {baseUrl}/models, format OpenAI-compatible).
 * Dipakai dropdown "Model default" di halaman Settings. Cache 5 menit di memori
 * karena gateway bisa punya ratusan model dan daftarnya jarang berubah.
 *
 * Respons memisahkan dua kelompok:
 * - models: model subscription utama (owned_by provider plan, mis. command-code)
 *   + rute otomatis auto/*
 * - others: model provider lain yang ikut terdaftar di gateway (gratis/eksperimental)
 * UI menampilkan `models` secara default; `others` muncul kalau user centang
 * "tampilkan semua".
 */
interface CacheEntry {
  models: string[]; // model subscription utama (provider plan + auto/*)
  others: string[]; // sisanya (provider gratis/eksperimental di gateway yang sama)
  ts: number;
}
const cache: CacheEntry = { models: [], others: [], ts: 0 };
const TTL = 5 * 60 * 1000;

export async function GET(req: Request) {
  const now = Date.now();
  // ?refresh=1 = paksa fetch ulang dari gateway, lewati cache
  const refresh = new URL(req.url).searchParams.get("refresh") === "1";
  if (!refresh && cache.models.length && now - cache.ts < TTL) {
    return NextResponse.json({ ...cache, cached: true });
  }

  const cfg = getLlmConfig();
  if (!cfg.apiKey) {
    return NextResponse.json(
      { error: "API key belum diisi — set di halaman Settings untuk memuat daftar model." },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(`${cfg.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return NextResponse.json(
        { error: `Gateway ${res.status}: ${text.slice(0, 200)}` },
        { status: 502 }
      );
    }
    const data = await res.json();
    const items: {
      id?: unknown;
      owned_by?: unknown;
      name?: unknown;
    }[] = Array.isArray(data?.data) ? data.data : [];

    // Model subscription utama = owned_by provider plan (command-code) yang BUKAN
    // alias duplikat, plus rute auto/*. Sisanya (provider gratis/eksperimental)
    // tetap tersedia lewat flag show_all di UI.
    const models: string[] = [];
    const others: string[] = [];
    const seen = new Set<string>();
    for (const m of items) {
      const id = typeof m?.id === "string" ? m.id : "";
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const owner = typeof m?.owned_by === "string" ? m.owned_by : "";
      const name = typeof m?.name === "string" ? m.name : "";
      if (owner === "command-code" || id.startsWith("auto/")) models.push(id);
      else others.push(id);
      void name;
    }
    models.sort();
    others.sort();
    cache.models = models;
    cache.others = others;
    cache.ts = now;
    return NextResponse.json({ models, others, cached: false });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengambil daftar model" },
      { status: 502 }
    );
  }
}
