"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface SourceProject {
  id: string;
  name: string;
  status: string;
  output_language: string;
}

export default function ClonePage() {
  const [projects, setProjects] = useState<SourceProject[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [idea, setIdea] = useState("");
  const [lang, setLang] = useState("id");
  const [opts, setOpts] = useState({ structure: true, stack: true, api_patterns: true, criteria_style: true });
  const [mode, setMode] = useState<"module" | "change">("module");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  useEffect(() => {
    fetch("/api/projects").then((r) => r.json()).then((d) => setProjects(d.items ?? []));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!sourceId) return setError("Pilih proyek sumber dulu");
    if (idea.trim().length < 20) return setError("Ide baru minimal 20 karakter");
    setBusy(true);
    const res = await fetch("/api/projects/clone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source_project_id: sourceId, idea_raw: idea, output_language: lang, clone_options: opts, ...(mode === "change" ? { meta: { kind: "change" } } : {}) }),
    });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (res.ok) router.push(`/projects/${data.slug}`);
    else setError(data.error ?? "Gagal clone");
  }

  const optMeta: Record<string, { label: string; hint: string }> = {
    structure: { label: "Struktur section & pola penulisan", hint: "15 section, gaya heading, cara menjelaskan" },
    stack: { label: "Pilihan tech stack", hint: "mis. Electron + SQLite + React" },
    api_patterns: { label: "Pola API & struktur data", hint: "gaya kontrak endpoint, penamaan entitas" },
    criteria_style: { label: "Gaya acceptance criteria", hint: "format checkbox Given/When/Then dsb." },
  };

  const src = projects.find((p) => p.id === sourceId);

  return (
    <main className="min-h-screen">
      <div className="max-w-2xl mx-auto p-6">
        <button onClick={() => router.back()} className="pf-btn pf-btn-ghost mb-4 -ml-2 text-xs">← Kembali</button>
        <h1 className="text-xl font-bold mb-1">Clone &amp; Adaptasi</h1>
        <p className="text-sm text-[color:var(--muted)] mb-4">
          PRD proyek sumber dipakai AI sebagai <em>referensi pola</em> — nama, fitur, dan data proyek lama tidak dibawa.
        </p>
        <div className="pf-seg mb-6">
          <button type="button" className={mode === "module" ? "on" : ""} onClick={() => setMode("module")}>✦ Module baru / produk baru</button>
          <button type="button" className={mode === "change" ? "on" : ""} onClick={() => setMode("change")}>✎ Perubahan kecil di aplikasi yang sudah jadi</button>
        </div>
        {mode === "change" && (
          <p className="pf-hint mb-6">
            Mode perubahan: PRD ringkas 9 section — Perilaku Saat Ini, Wajib Tidak Berubah, Review Flags (Safe / Needs review / Blocked), Acceptance Criteria Given/When/Then. Kontrak repo dari proyek sumber ikut dipatuhi.
          </p>
        )}
        <form onSubmit={submit} className="space-y-5">
          {/* sumber */}
          <div className="pf-card pf-panel">
            <label className="pf-label">Proyek sumber <span className="text-[color:var(--accent)]">*</span></label>
            {projects.length === 0 ? (
              <p className="text-sm text-[color:var(--muted)] py-2">
                Belum ada proyek. <a href="/projects/new" className="text-[color:var(--accent-hover)]">Buat proyek pertama</a> dulu.
              </p>
            ) : (
              <div className="space-y-2">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSourceId(p.id === sourceId ? "" : p.id)}
                    className={`w-full text-left rounded-lg px-3 py-2.5 border transition-colors ${
                      sourceId === p.id
                        ? "border-[color:var(--accent)] bg-[rgba(99,102,241,0.1)]"
                        : "border-[color:var(--border)] hover:border-[#3a3a46]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{p.name}</span>
                      <span className="pf-chip ml-auto">{p.output_language}</span>
                      <span className="pf-chip">{p.status}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
            {src && <p className="pf-hint mt-2">Sumber: {src.name} — pola terpilih di bawah akan diwarisi.</p>}
          </div>

          {/* ide baru */}
          <div className="pf-card pf-panel">
            <label className="pf-label">{mode === "change" ? "Perubahan yang diinginkan" : "Ide baru"} <span className="text-[color:var(--accent)]">*</span></label>
            <textarea
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              rows={6}
              placeholder={mode === "change"
                ? "Contoh: di stopwatch module, tambah opsi lap time — catat waktu per lap tanpa reset timer utama."
                : "Contoh: sama-sama aplikasi desktop, tapi kali ini untuk manajemen stok gudang —\nscan barcode, peringatan stok minimum, laporan bulanan."}
              className="pf-input"
            />
            <div className="flex justify-between mt-1.5">
              <p className="pf-hint">{mode === "change" ? "Sebut area aplikasi yang disentuh — sisanya relatif terhadap perilaku sekarang." : "Boleh sejenis atau beda domain — yang diwarisi hanya polanya."}</p>
              <p className={`text-[11px] tabular-nums ${idea.trim().length >= 20 ? "text-[color:var(--green)]" : "text-[color:var(--muted)]"}`}>
                {idea.trim().length} kar
              </p>
            </div>
          </div>

          {/* pola yang diwarisi (hanya mode module — PRD perubahan ringkas, tidak mewarisi pola produk) */}
          {mode === "module" && (
          <div className="pf-card pf-panel">
            <p className="text-xs font-semibold text-[color:var(--muted)] uppercase tracking-wide mb-3">Pola yang diwarisi dari sumber</p>
            <div className="space-y-2">
              {(Object.keys(opts) as (keyof typeof opts)[]).map((k) => (
                <label
                  key={k}
                  className="flex items-start gap-3 rounded-lg px-3 py-2.5 border border-[color:var(--border)] cursor-pointer hover:border-[#3a3a46] transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={opts[k]}
                    onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })}
                    className="mt-0.5 accent-[color:var(--accent)]"
                  />
                  <span>
                    <span className="block text-sm">{optMeta[k].label}</span>
                    <span className="block text-[11px] text-[color:var(--muted)]">{optMeta[k].hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          )}

          {/* bahasa */}
          <div className="pf-card pf-panel">
            <label className="pf-label">Bahasa output PRD baru</label>
            <div className="pf-seg">
              <button type="button" className={lang === "id" ? "on" : ""} onClick={() => setLang("id")}>🇮🇩 Indonesia</button>
              <button type="button" className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>🇬🇧 English</button>
            </div>
            <p className="pf-hint mt-1.5">Tidak harus sama dengan bahasa PRD sumber.</p>
          </div>

          {error && <p className="text-sm text-[color:var(--red)]">{error}</p>}
          <button type="submit" disabled={busy || projects.length === 0} className="pf-btn pf-btn-primary">
            {busy ? "Membuat…" : mode === "change" ? "Buat PRD Perubahan →" : "Buat Proyek Clone →"}
          </button>
        </form>
      </div>
    </main>
  );
}
