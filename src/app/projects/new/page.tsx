"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DESIGN_PRESETS } from "@/lib/prompts";

const PLATFORMS = [
  { id: "web", label: "Web", icon: "🌐" },
  { id: "desktop", label: "Desktop", icon: "🖥️" },
  { id: "mobile", label: "Mobile", icon: "📱" },
  { id: "web+mobile", label: "Web + Mobile", icon: "🔁" },
];

const AUDIENCES = [
  { id: "freelance", label: "Freelancer", example: "desainer, penulis, developer independen" },
  { id: "umkm", label: "UMKM / Warung", example: "pemilik toko kecil, kasir, admin" },
  { id: "internal", label: "Tim internal", example: "tim kecil 2-20 orang di satu kantor" },
  { id: "personal", label: "Pribadi", example: "saya sendiri, pengguna individu" },
  { id: "pelajar", label: "Pelajar / Mahasiswa", example: "SMA, mahasiswa, belajar mandiri" },
];

export default function NewProject() {
  const [mode, setMode] = useState<"ide" | "import">("ide");
  const [idea, setIdea] = useState("");
  const [importMd, setImportMd] = useState("");
  const [importName, setImportName] = useState("");
  const [name, setName] = useState("");
  const [lang, setLang] = useState("id");
  const [platform, setPlatform] = useState("");
  const [platformCustom, setPlatformCustom] = useState("");
  const [audiencePreset, setAudiencePreset] = useState("");
  const [targetUser, setTargetUser] = useState("");
  const [designPreset, setDesignPreset] = useState("auto");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.setting?.default_output_language === "en") setLang("en");
      })
      .catch(() => {});
  }, []);

  const platformValue = platform === "__custom__" ? platformCustom.trim() : platform;

  function pickAudience(id: string) {
    setAudiencePreset(id);
    const found = AUDIENCES.find((a) => a.id === id);
    setTargetUser(found ? found.label : "");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (mode === "import") {
      if (!importMd.trim()) {
        setError("Tempel isi PRD markdown, atau pilih file .md dulu.");
        return;
      }
      setBusy(true);
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prd_md: importMd,
          name: importName || name || "PRD diimport",
          output_language: lang,
        }),
      });
      setBusy(false);
      const data = await res.json().catch(() => ({}));
      if (res.ok) router.push(`/projects/${data.slug}`);
      else setError(data.error ?? "Gagal mengimport PRD");
      return;
    }
    if (idea.trim().length < 20) {
      setError("Ide minimal 20 karakter — jelaskan masalah yang mau diselesaikan, untuk siapa, dan perilaku utamanya.");
      return;
    }
    if (platform === "__custom__" && !platformCustom.trim()) {
      setError("Tulis platform-nya dulu, atau pilih salah satu pilihan.");
      return;
    }
    setBusy(true);
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idea_raw: idea,
        name: name || undefined,
        output_language: lang,
        meta: { targetUser, platform: platformValue, designPreset },
      }),
    });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (res.ok) router.push(`/projects/${data.slug}`);
    else setError(data.error ?? "Gagal membuat proyek");
  }

  return (
    <main className="min-h-screen">
      <div className="max-w-2xl mx-auto p-6">
        <button onClick={() => router.back()} className="pf-btn-ghost pf-btn mb-4 -ml-2 text-xs">← Kembali</button>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h1 className="text-xl font-bold">Proyek Baru</h1>
          <Link href="/projects/clone?mode=feature" className="text-xs text-[color:var(--accent-hover)] hover:underline">
            + Tambah fitur pada proyek existing →
          </Link>
        </div>
        <div className="pf-seg mb-2">
          <button type="button" className={mode === "ide" ? "on" : ""} onClick={() => setMode("ide")}>✦ Ide aplikasi baru</button>
          <button type="button" className={mode === "import" ? "on" : ""} onClick={() => setMode("import")}>⬆ Import PRD</button>
        </div>
        <p className="text-sm text-[color:var(--muted)] mb-6">
          {mode === "ide"
            ? "Satu input wajib: idenya. Sisanya opsional — membantu AI menyusun PRD 15 section, diagram ERD/Sequence, & DESIGN.md."
            : "Buat proyek sumber dari PRD yang sudah ada (mis. PRD aplikasi induk seperti KitForge) — nanti jadi induk untuk Tambah Fitur atau Clone."}
        </p>
        {mode === "import" ? (
          <div className="pf-card pf-panel space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="pf-label">Nama proyek sumber</label>
                <input value={importName} onChange={(e) => setImportName(e.target.value)} placeholder="mis. KitForge (aplikasi induk)" className="pf-input" />
              </div>
              <div>
                <label className="pf-label">File .md (opsional)</label>
                <input
                  type="file"
                  accept=".md,.markdown,.txt"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setImportMd(await f.text());
                      if (!importName) setImportName(f.name.replace(/\.(md|markdown|txt)$/i, ""));
                    }
                  }}
                  className="pf-input"
                />
              </div>
            </div>
            <div>
              <label className="pf-label">Isi PRD markdown <span className="text-[color:var(--accent)]">*</span></label>
              <textarea
                value={importMd}
                onChange={(e) => setImportMd(e.target.value)}
                rows={14}
                placeholder="Tempel isi PRD di sini, atau pilih file di atas…"
                className="pf-input font-mono text-xs"
              />
              <p className="pf-hint mt-1.5">{importMd.trim().length.toLocaleString("id-ID")} karakter — PRD disimpan langsung sebagai versi 1, validasi jalan otomatis.</p>
            </div>
            {error && <p className="text-sm text-[color:var(--red)]">{error}</p>}
            <button type="button" onClick={submit} disabled={busy} className="pf-btn pf-btn-primary">
              {busy ? "Mengimport…" : "Import PRD →"}
            </button>
          </div>
        ) : (
        <form onSubmit={submit} className="space-y-5">
          {/* ide */}
          <div className="pf-card pf-panel">
            <label className="pf-label">Deskripsi ide <span className="text-[color:var(--accent)]">*</span></label>
            <textarea
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              rows={7}
              placeholder={"Contoh: Aplikasi catatan keuangan harian untuk freelance desainer —\ncatat pemasukan per invoice, tagih otomatis tiap bulan, dan rekap pajak\ntahunan yang bisa diekspor CSV."}
              className="pf-input"
            />
            <div className="flex items-center justify-between mt-1.5">
              <p className="pf-hint">Tulis seperti kamu menjelaskan ke teman. Min. 20 karakter.</p>
              <p className={`text-[11px] tabular-nums ${idea.trim().length >= 20 ? "text-[color:var(--green)]" : "text-[color:var(--muted)]"}`}>
                {idea.trim().length} kar
              </p>
            </div>
          </div>

          {/* konteks opsional */}
          <div className="pf-card pf-panel space-y-5">
            <p className="text-xs font-semibold text-[color:var(--muted)] uppercase tracking-wide">Konteks tambahan — opsional</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="pf-label">Nama proyek</label>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kosong = diambil dari ide" className="pf-input" />
              </div>
              <div>
                <label className="pf-label">Bahasa output PRD</label>
                <div className="pf-seg">
                  <button type="button" className={lang === "id" ? "on" : ""} onClick={() => setLang("id")}>🇮🇩 Indonesia</button>
                  <button type="button" className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>🇬🇧 English</button>
                </div>
                <p className="pf-hint">Bahasa dokumen PRD, bukan UI.</p>
              </div>
            </div>

            {/* platform */}
            <div>
              <label className="pf-label">Platform</label>
              <div className="flex flex-wrap gap-2">
                {PLATFORMS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPlatform(platform === p.id ? "" : p.id)}
                    className={`rounded-lg px-3 py-2 text-xs font-medium border transition-colors ${
                      platform === p.id ? "border-[color:var(--accent)] bg-[rgba(99,102,241,0.12)] text-white" : "border-[color:var(--border)] text-[color:var(--muted)] hover:text-white hover:border-[#3a3a46]"
                    }`}
                  >
                    <span className="mr-1">{p.icon}</span>{p.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPlatform(platform === "__custom__" ? "" : "__custom__")}
                  className={`rounded-lg px-3 py-2 text-xs font-medium border transition-colors ${
                    platform === "__custom__" ? "border-[color:var(--accent)] bg-[rgba(99,102,241,0.12)] text-white" : "border-dashed border-[color:var(--border)] text-[color:var(--muted)] hover:text-white"
                  }`}
                >
                  ✎ Tulis sendiri…
                </button>
              </div>
              {platform === "__custom__" && (
                <input
                  value={platformCustom}
                  onChange={(e) => setPlatformCustom(e.target.value)}
                  autoFocus
                  placeholder="mis. CLI, desktop Windows, bot Telegram, extension Chrome…"
                  className="pf-input mt-2"
                />
              )}
              {!platform && <p className="pf-hint">Dikosongkan = AI memilih platform paling masuk akal untuk ide ini (bertanda [asumsi]).</p>}
            </div>

            {/* target pengguna */}
            <div>
              <label className="pf-label">Target pengguna</label>
              <div className="flex flex-wrap gap-2 mb-2">
                {AUDIENCES.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => (audiencePreset === a.id ? (setAudiencePreset(""), setTargetUser("")) : pickAudience(a.id))}
                    title={`mis. ${a.example}`}
                    className={`rounded-lg px-3 py-2 text-xs font-medium border transition-colors ${
                      audiencePreset === a.id ? "border-[color:var(--accent)] bg-[rgba(99,102,241,0.12)] text-white" : "border-[color:var(--border)] text-[color:var(--muted)] hover:text-white hover:border-[#3a3a46]"
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
              <input
                value={targetUser}
                onChange={(e) => {
                  setTargetUser(e.target.value);
                  setAudiencePreset("");
                }}
                placeholder="atau tulis sendiri, mis. pemilik warung makan yang tidak terbiasa aplikasi kasir…"
                className="pf-input"
              />
              {audiencePreset && (
                <p className="pf-hint">Contoh {AUDIENCES.find((a) => a.id === audiencePreset)?.label}: {AUDIENCES.find((a) => a.id === audiencePreset)?.example}. Edit bebas di atas.</p>
              )}
              {!audiencePreset && !targetUser && <p className="pf-hint">Dikosongkan = AI menentukan persona paling relevan (bertanda [asumsi]).</p>}
            </div>

            {/* arah visual FE / Anti-AI-Slop */}
            <div>
              <label className="pf-label">Arah Visual Frontend (untuk DESIGN.md · Anti-AI-Slop)</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DESIGN_PRESETS.map((dp) => (
                  <button
                    key={dp.id}
                    type="button"
                    onClick={() => setDesignPreset(dp.id)}
                    className={`text-left rounded-lg px-3 py-2 border transition-colors ${
                      designPreset === dp.id
                        ? "border-[color:var(--accent)] bg-[rgba(99,102,241,0.12)] text-white"
                        : "border-[color:var(--border)] text-[color:var(--muted)] hover:text-white hover:border-[#3a3a46]"
                    }`}
                  >
                    <span className="block text-xs font-semibold text-[color:var(--text)]">{dp.label}</span>
                    <span className="block text-[11px] text-[color:var(--muted)] mt-0.5 leading-snug">{dp.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error && <p className="text-sm text-[color:var(--red)]">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="pf-btn pf-btn-primary">
              {busy ? "Membuat…" : "Buat Proyek →"}
            </button>
          </div>
        </form>
        )}
      </div>
    </main>
  );
}
