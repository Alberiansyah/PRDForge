"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

interface SourceProject {
  id: string;
  name: string;
  status: string;
  output_language: string;
}

type CloneMode = "feature" | "change" | "module";

function CloneInner() {
  const searchParams = useSearchParams();
  const initialSource = searchParams.get("source") ?? "";
  const initialModeParam = searchParams.get("mode");
  const initialMode: CloneMode =
    initialModeParam === "change" ? "change" : initialModeParam === "module" ? "module" : "feature";

  const [projects, setProjects] = useState<SourceProject[]>([]);
  const [sourceId, setSourceId] = useState(initialSource);
  const [idea, setIdea] = useState("");
  const [lang, setLang] = useState("id");
  const [opts, setOpts] = useState({ structure: true, stack: true, api_patterns: true, criteria_style: true });
  const [mode, setMode] = useState<CloneMode>(initialMode);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  useEffect(() => {
    fetch("/api/projects")
      .then((r) => r.json())
      .then((d) => setProjects(d.items ?? []));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!sourceId) return setError("Pilih proyek induk / sumber dulu");
    if (idea.trim().length < 20) return setError("Deskripsi minimal 20 karakter");
    setBusy(true);
    const kind = mode === "module" ? "new" : mode;
    const res = await fetch("/api/projects/clone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source_project_id: sourceId,
        idea_raw: idea,
        output_language: lang,
        clone_options: opts,
        meta: { kind },
      }),
    });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (res.ok) router.push(`/projects/${data.slug}`);
    else setError(data.error ?? "Gagal membuat proyek");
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
        <h1 className="text-xl font-bold mb-1">Tambah Fitur / Clone &amp; Adaptasi</h1>
        <p className="text-sm text-[color:var(--muted)] mb-4">
          Buat PRD fitur tambahan baru di produk yang sudah ada, perubahan terfokus, atau clone pola untuk produk terpisah.
        </p>
        <div className="pf-seg mb-3 flex-wrap">
          <button type="button" className={mode === "feature" ? "on" : ""} onClick={() => setMode("feature")}>
            ✦ Tambah Fitur Baru (11 sec)
          </button>
          <button type="button" className={mode === "change" ? "on" : ""} onClick={() => setMode("change")}>
            ✎ Perubahan Kecil (9 sec)
          </button>
          <button type="button" className={mode === "module" ? "on" : ""} onClick={() => setMode("module")}>
            ⎘ Clone ke Produk Baru (15 sec)
          </button>
        </div>
        <p className="pf-hint mb-6">
          {mode === "feature"
            ? "Mode Fitur Baru (11 section): mewarisi konteks DB, API, kontrak repo, & DESIGN.md produk induk — lengkap dengan Dampak Modul, Wajib Tidak Berubah, Migrasi DB, Kontrak API, Blueprint UI, & Review Flags."
            : mode === "change"
              ? "Mode Perubahan Kecil (9 section): PRD ringkas 1–2 halaman — Perilaku Saat Ini, Wajib Tidak Berubah, Given/When/Then, Edge Cases, & Review Flags (Safe / Needs review / Blocked)."
              : "Mode Clone Produk Baru (15 section): hanya mewarisi pola arsitektur/penulisan — nama, entitas, & fitur produk sumber tidak dibawa."}
        </p>
        <form onSubmit={submit} className="space-y-5">
          {/* sumber */}
          <div className="pf-card pf-panel">
            <label className="pf-label">
              {mode === "module" ? "Proyek sumber pola" : "Produk induk (yang akan ditambah/diubah)"} <span className="text-[color:var(--accent)]">*</span>
            </label>
            {projects.length === 0 ? (
              <p className="text-sm text-[color:var(--muted)] py-2">
                Belum ada proyek. <a href="/projects/new" className="text-[color:var(--accent-hover)]">Buat atau import proyek pertama</a> dulu.
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-auto pr-1">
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
            {src && (
              <p className="pf-hint mt-2">
                {mode === "module"
                  ? `Sumber pola: ${src.name} — pola terpilih di bawah akan diwarisi.`
                  : `Induk: ${src.name} — PRD induk, kontrak repo, dan DESIGN.md induk akan dijadikan konteks integrasi.`}
              </p>
            )}
          </div>

          {/* ide baru */}
          <div className="pf-card pf-panel">
            <label className="pf-label">
              {mode === "feature"
                ? "Fitur / modul baru yang ingin ditambahkan"
                : mode === "change"
                  ? "Perubahan yang diinginkan"
                  : "Ide produk baru"}{" "}
              <span className="text-[color:var(--accent)]">*</span>
            </label>
            <textarea
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              rows={6}
              placeholder={
                mode === "feature"
                  ? "Contoh: Tambah modul Laporan Keuangan & Ekspor Pajak — user bisa filter transaksi per kuartal, lihat grafik arus kas, dan ekspor CSV/PDF."
                  : mode === "change"
                    ? "Contoh: di stopwatch module, tambah opsi lap time — catat waktu per lap tanpa reset timer utama."
                    : "Contoh: sama-sama aplikasi desktop, tapi kali ini untuk manajemen stok gudang — scan barcode, peringatan stok minimum, laporan bulanan."
              }
              className="pf-input"
            />
            <div className="flex justify-between mt-1.5">
              <p className="pf-hint">
                {mode === "module"
                  ? "Boleh sejenis atau beda domain — yang diwarisi hanya polanya."
                  : "Jelaskan masalah, alur pengguna, & bagian aplikasi induk yang disentuh."}
              </p>
              <p className={`text-[11px] tabular-nums ${idea.trim().length >= 20 ? "text-[color:var(--green)]" : "text-[color:var(--muted)]"}`}>
                {idea.trim().length} kar
              </p>
            </div>
          </div>

          {/* pola yang diwarisi (hanya mode clone produk baru) */}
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
            {busy
              ? "Membuat…"
              : mode === "feature"
                ? "Buat PRD Fitur Baru →"
                : mode === "change"
                  ? "Buat PRD Perubahan →"
                  : "Buat Proyek Clone →"}
          </button>
        </form>
      </div>
    </main>
  );
}

export default function ClonePage() {
  return (
    <Suspense fallback={<main className="min-h-screen p-6 text-sm text-[color:var(--muted)]">Memuat…</main>}>
      <CloneInner />
    </Suspense>
  );
}
