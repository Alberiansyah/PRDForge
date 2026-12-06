"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function SettingsPage() {
  const [provider, setProvider] = useState("openai-compatible");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiKeySet, setApiKeySet] = useState(false);
  const [model, setModel] = useState("");
  const [defaultLang, setDefaultLang] = useState("id");
  const [override, setOverride] = useState("");
  const [msg, setMsg] = useState("");
  const [msgOk, setMsgOk] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/settings").then((r) => r.json()).then((d) => {
      const s = d.setting;
      setProvider(s.provider);
      setBaseUrl(s.base_url ?? "");
      setApiKeySet(s.api_key_set);
      setModel(s.model);
      setDefaultLang(s.default_output_language);
      setOverride(s.master_prompt_override ?? "");
    });
  }, []);

  function flash(text: string, ok: boolean) {
    setMsg(text);
    setMsgOk(ok);
  }

  async function save() {
    setBusy(true);
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider,
        base_url: baseUrl,
        api_key: apiKey || undefined,
        model,
        default_output_language: defaultLang,
        master_prompt_override: override,
      }),
    });
    setBusy(false);
    if (res.ok) {
      flash("Tersimpan — berlaku untuk generate berikutnya.", true);
      setApiKey("");
    } else flash("Gagal menyimpan.", false);
  }

  async function test() {
    setBusy(true);
    const res = await fetch("/api/settings", { method: "POST" });
    const data = await res.json();
    setBusy(false);
    flash(data.ok ? `Koneksi OK — ${data.model} membalas: "${data.reply}"` : `Gagal: ${data.error}`, data.ok);
  }

  return (
    <main className="min-h-screen">
      <div className="max-w-2xl mx-auto p-6">
        <header className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-xl font-bold">Pengaturan</h1>
            <p className="text-sm text-[color:var(--muted)]">Koneksi LLM &amp; perilaku generator</p>
          </div>
          <Link href="/" className="pf-btn pf-btn-ghost text-xs">← Dashboard</Link>
        </header>

        <div className="space-y-5">
          {/* koneksi LLM */}
          <div className="pf-card pf-panel space-y-4">
            <p className="text-xs font-semibold text-[color:var(--muted)] uppercase tracking-wide">Koneksi LLM</p>

            <div>
              <label className="pf-label">Provider</label>
              <div className="pf-seg">
                <button type="button" className={provider === "openai-compatible" ? "on" : ""} onClick={() => setProvider("openai-compatible")}>
                  OpenAI-compatible
                </button>
                <button type="button" className={provider === "anthropic" ? "on" : ""} onClick={() => setProvider("anthropic")}>
                  Anthropic (via gateway)
                </button>
              </div>
              <p className="pf-hint mt-1.5">Gateway lokal (OmniRoute, LiteLLM, Ollama) maupun API resmi — semua lewat format OpenAI.</p>
            </div>

            <div>
              <label className="pf-label">Base URL</label>
              <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="http://localhost:20128/v1" className="pf-input font-mono" />
            </div>

            <div>
              <label className="pf-label">
                API Key{" "}
                {apiKeySet ? (
                  <span className="text-[color:var(--green)] normal-case">· terpasang ✓</span>
                ) : (
                  <span className="normal-case">· belum ada</span>
                )}
              </label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={apiKeySet ? "Ketik untuk mengganti (kosong = tetap)" : "sk-…"}
                className="pf-input font-mono"
              />
              <p className="pf-hint">Disimpan terenkripsi AES-256-GCM di database lokal.</p>
            </div>

            <div>
              <label className="pf-label">Model default</label>
              <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="cmd/deepseek/deepseek-v4.1-flash" className="pf-input font-mono" />
            </div>

            <div>
              <label className="pf-label">Bahasa output default</label>
              <div className="pf-seg">
                <button type="button" className={defaultLang === "id" ? "on" : ""} onClick={() => setDefaultLang("id")}>🇮🇩 Indonesia</button>
                <button type="button" className={defaultLang === "en" ? "on" : ""} onClick={() => setDefaultLang("en")}>🇬🇧 English</button>
              </div>
              <p className="pf-hint mt-1.5">Dipakai sebagai pilihan awal di form proyek baru.</p>
            </div>
          </div>

          {/* master prompt */}
          <div className="pf-card pf-panel">
            <p className="text-xs font-semibold text-[color:var(--muted)] uppercase tracking-wide mb-3">Master Prompt</p>
            <label className="pf-label">Override (kosong = template bawaan)</label>
            <textarea value={override} onChange={(e) => setOverride(e.target.value)} rows={8} className="pf-input text-xs" placeholder="Biarkan kosong kecuali tahu apa yang diubah — template bawaan sudah memuat struktur 15 section, aturan [asumsi], dan gaya acceptance criteria." />
            {override && (
              <div className="flex items-center gap-2 mt-2">
                <button type="button" onClick={() => setOverride("")} className="text-xs text-[color:var(--amber)] hover:underline">
                  ↺ Reset ke template bawaan
                </button>
                <span className="text-[11px] text-[color:var(--muted)]">override aktif — semua generate baru memakai teks ini</span>
              </div>
            )}
          </div>

          {msg && (
            <p className={`text-sm rounded-lg px-3 py-2 border ${msgOk ? "text-[color:var(--green)] border-[rgba(16,185,129,0.3)] bg-[rgba(16,185,129,0.08)]" : "text-[color:var(--red)] border-[rgba(239,68,68,0.3)] bg-[rgba(239,68,68,0.08)]"}`}>
              {msg}
            </p>
          )}

          <div className="flex gap-2">
            <button onClick={save} disabled={busy} className="pf-btn pf-btn-primary">Simpan</button>
            <button onClick={test} disabled={busy} className="pf-btn">Test Koneksi</button>
          </div>
        </div>
      </div>
    </main>
  );
}
