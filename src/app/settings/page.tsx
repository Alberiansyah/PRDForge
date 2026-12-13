"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

export default function SettingsPage() {
  const [provider, setProvider] = useState("openai-compatible");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiKeySet, setApiKeySet] = useState(false);
  const [model, setModel] = useState("");
  const [modelList, setModelList] = useState<string[]>([]);
  const [otherModels, setOtherModels] = useState<string[]>([]);
  const [showAllModels, setShowAllModels] = useState(false);
  const [modelListErr, setModelListErr] = useState("");
  const [modelOpen, setModelOpen] = useState(false);
  const [modelQuery, setModelQuery] = useState("");
  const modelWrapRef = useRef<HTMLDivElement | null>(null);
  const [effort, setEffort] = useState("");
  const [maxTokens, setMaxTokens] = useState<string>("179200");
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
      setEffort(s.reasoning_effort ?? "");
      setMaxTokens(s.max_tokens ? String(s.max_tokens) : "179200");
      setDefaultLang(s.default_output_language);
      setOverride(s.master_prompt_override ?? "");
      if (s.api_key_set) loadModelList();
    });
  }, []);


  function loadModelList(openAfter = false) {
    setModelListErr("");
    // refresh=1: muat ulang dari gateway tanpa menunggu cache 5 menit kadaluarsa
    fetch("/api/llm-models?refresh=1").then((r) => r.json()).then((d) => {
      if (d.models?.length || d.others?.length) {
        setModelList(d.models ?? []);
        setOtherModels(d.others ?? []);
        if (openAfter) setModelOpen(true);
      } else setModelListErr(d.error ?? "Daftar model kosong");
    }).catch(() => setModelListErr("Gagal mengambil daftar model"));
  }

  // tutup dropdown model saat klik di luar
  useEffect(() => {
    if (!modelOpen) return;
    function onClick(e: MouseEvent) {
      if (modelWrapRef.current && !modelWrapRef.current.contains(e.target as Node)) setModelOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [modelOpen]);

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
        reasoning_effort: effort,
        max_tokens: maxTokens === "" ? "" : maxTokens,
        default_output_language: defaultLang,
        master_prompt_override: override,
      }),
    });
    setBusy(false);
    if (res.ok) {
      flash("Tersimpan — berlaku untuk generate berikutnya.", true);
      setApiKey("");
      // beri tahu halaman lain (mis. project page) agar badge konfigurasi ikut terupdate live
      try {
        const ch = new BroadcastChannel("pf-settings");
        ch.postMessage({ changed: Date.now() });
        ch.close();
      } catch {}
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
              <div ref={modelWrapRef} className="relative flex gap-2">
                <input
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  onFocus={() => { if (modelList.length && !modelOpen) setModelOpen(true); }}
                  placeholder="cmd/deepseek/deepseek-v4.1-flash"
                  className="pf-input font-mono"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setModelOpen((o) => !o)}
                  className="pf-btn text-xs whitespace-nowrap"
                  title={modelList.length ? "Buka daftar model subscription dari gateway" : "Muat daftar model dari gateway"}
                >
                  ▼ {modelList.length ? `${modelList.length} model subs` : "Muat list"}
                </button>
                {modelOpen && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-1.5 rounded-lg border p-2 shadow-xl" style={{ background: "var(--surface-2)", borderColor: "var(--border)", maxHeight: "22rem" }}>
                    <input
                      value={modelQuery}
                      onChange={(e) => setModelQuery(e.target.value)}
                      placeholder="Cari model… (mis. deepseek, glm, kimi)"
                      className="pf-input text-xs mb-2"
                      autoFocus
                    />
                    {modelListErr ? (
                      <p className="pf-hint text-[color:var(--amber)]">{modelListErr}</p>
                    ) : modelList.length === 0 ? (
                      <p className="pf-hint">Daftar belum dimuat — klik tombol ▼ Muat list.</p>
                    ) : (
                      (() => {
                        const q = modelQuery.trim().toLowerCase();
                        const pool = showAllModels ? [...modelList, ...otherModels] : modelList;
                        const filtered = q ? pool.filter((m) => m.toLowerCase().includes(q)) : pool;
                        const shown = filtered.slice(0, 300);
                        return (
                          <>
                            <label className="flex items-center gap-1.5 px-1 pb-1.5 text-[11px] cursor-pointer select-none" style={{ color: "var(--muted)" }}>
                              <input
                                type="checkbox"
                                checked={showAllModels}
                                onChange={(e) => setShowAllModels(e.target.checked)}
                                className="accent-[color:var(--accent)]"
                              />
                              Tampilkan semua model ({(modelList.length + otherModels.length).toLocaleString("id-ID")}) — termasuk provider non-subscription
                            </label>
                            <div className="overflow-y-auto" style={{ maxHeight: "17rem" }}>
                              {shown.map((m) => (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => { setModel(m); setModelOpen(false); setModelQuery(""); }}
                                  className={`block w-full text-left px-2 py-1.5 text-xs font-mono rounded hover:bg-[rgba(99,102,241,0.15)] ${m === model ? "bg-[rgba(99,102,241,0.2)]" : ""}`}
                                >
                                  {m}
                                </button>
                              ))}
                              {filtered.length > 300 && (
                                <p className="pf-hint px-2 py-1">{filtered.length - 300} model lain disembunyikan — persempit pencarian.</p>
                              )}
                              {filtered.length === 0 && q && (
                                <button
                                  type="button"
                                  onClick={() => { setModel(q); setModelOpen(false); setModelQuery(""); }}
                                  className="block w-full text-left px-2 py-1.5 text-xs rounded border border-dashed hover:bg-[rgba(99,102,241,0.15)]"
                                  style={{ borderColor: "var(--border)", color: "var(--muted)" }}
                                  title="Model ini tidak terdaftar di gateway (unlisted), tapi masih bisa dipakai kalau routing-nya mendukung"
                                >
                                  Gunakan “{q}” sebagai model custom (unlisted)
                                </button>
                              )}
                              {filtered.length === 0 && !q && <p className="pf-hint px-2 py-1">Ketik untuk mencari model.</p>}
                            </div>
                          </>
                        );
                      })()
                    )}
                  </div>
                )}
              </div>
              {modelListErr && <p className="pf-hint mt-1.5 text-[color:var(--amber)]">{modelListErr} — ketik manual tetap bisa.</p>}
            </div>

            <div>
              <label className="pf-label">Reasoning Effort</label>
              <div className="pf-seg">
                <button type="button" className={effort === "" ? "on" : ""} onClick={() => setEffort("")}>Default</button>
                <button type="button" className={effort === "low" ? "on" : ""} onClick={() => setEffort("low")}>Low</button>
                <button type="button" className={effort === "medium" ? "on" : ""} onClick={() => setEffort("medium")}>Medium</button>
                <button type="button" className={effort === "high" ? "on" : ""} onClick={() => setEffort("high")}>High</button>
              </div>
              <p className="pf-hint mt-1.5">Kontrol budget &quot;thinking&quot; model reasoning — dikirim sebagai reasoning_effort ke gateway. Default = keputusan model sendiri; Low paling hemat token, High paling teliti. Gateway yang tidak mendukung parameter ini akan mengabaikannya.</p>
            </div>

            <div>
              <label className="pf-label">Max token respons</label>
              <div className="flex gap-2 items-center">
                <input
                  type="number"
                  min={1024}
                  max={200000}
                  step={1000}
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(e.target.value)}
                  placeholder="179200"
                  className="pf-input font-mono"
                  style={{ maxWidth: "12rem" }}
                />
                <button type="button" onClick={() => setMaxTokens("")} className="pf-btn text-xs whitespace-nowrap" title="Kembalikan ke default 179200">
                  ↺ Default
                </button>
              </div>
              <p className="pf-hint mt-1.5">Batas panjang respons streaming generate/revise/translate (1024–200000; kosong = default 179200 = 175k biner). Berlaku di generate berikutnya — termasuk auto-continue.</p>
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
