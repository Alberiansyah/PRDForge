"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface ProjectItem {
  id: string;
  slug: string;
  name: string;
  status: string;
  output_language: string;
  updated_at: number;
  idea_snippet: string;
  source_project_id: string | null;
  kind?: "new" | "feature" | "change";
  has_design_md?: boolean;
  export_count_paste?: number;
  export_count_commit?: number;
}

const STATUS: Record<string, { label: string; cls: string }> = {
  ide: { label: "Ide", cls: "bg-[#2b2b38] text-[color:var(--muted)]" },
  klarifikasi: { label: "Klarifikasi", cls: "bg-[rgba(245,158,11,0.15)] text-[color:var(--amber)]" },
  draft: { label: "Draft", cls: "bg-[rgba(99,102,241,0.15)] text-indigo-300" },
  final: { label: "Final", cls: "bg-[rgba(16,185,129,0.15)] text-[color:var(--green)]" },
};

export default function Dashboard() {
  const [items, setItems] = useState<ProjectItem[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [confirmDel, setConfirmDel] = useState<string | null>(null); // slug yang menunggu konfirmasi

  async function load() {
    setLoading(true);
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    const res = await fetch(`/api/projects?${params}`);
    const data = await res.json();
    setItems(data.items ?? []);
    setLoading(false);
  }

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, status]);

  async function deleteProject(slug: string) {
    const res = await fetch(`/api/projects/${slug}`, { method: "DELETE" });
    if (res.ok) {
      setItems((prev) => prev.filter((p) => p.slug !== slug));
      setConfirmDel(null);
    }
  }

  return (
    <main className="min-h-screen">
      <div className="max-w-5xl mx-auto p-6">
        <header className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[color:var(--accent)] flex items-center justify-center shadow-[0_4px_14px_rgba(99,102,241,0.3)]">
              <span className="text-base font-black text-white">P</span>
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">PRDForge</h1>
              <p className="text-xs text-[color:var(--muted)]">Ide → PRD terstruktur siap eksekusi agent</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Link href="/settings" className="pf-btn pf-btn-ghost text-xs">
              ⚙ Pengaturan
            </Link>
            <Link href="/projects/new" className="pf-btn pf-btn-primary text-xs">
              + Proyek Baru
            </Link>
          </div>
        </header>

        <div className="flex gap-2 mb-6">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama atau isi ide…"
            className="pf-input flex-1"
          />
          <div className="pf-seg shrink-0">
            <button className={status === "" ? "on" : ""} onClick={() => setStatus("")}>Semua</button>
            <button className={status === "ide" ? "on" : ""} onClick={() => setStatus("ide")}>Ide</button>
            <button className={status === "klarifikasi" ? "on" : ""} onClick={() => setStatus("klarifikasi")}>Klarifikasi</button>
            <button className={status === "draft" ? "on" : ""} onClick={() => setStatus("draft")}>Draft</button>
            <button className={status === "final" ? "on" : ""} onClick={() => setStatus("final")}>Final</button>
          </div>
          <Link href="/projects/clone" className="pf-btn text-xs shrink-0" title="Tambah fitur baru di aplikasi existing, perubahan kecil, atau clone pola">
            ⎘ Fitur / Clone
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="pf-card h-28 animate-pulse opacity-40" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="pf-card border-dashed p-12 text-center">
            <p className="text-3xl mb-3">📋</p>
            <p className="font-medium mb-1">
              {q || status ? "Tidak ada proyek yang cocok" : "Belum ada proyek"}
            </p>
            <p className="text-sm text-[color:var(--muted)] mb-4">
              Mulai dari ide mentah — AI akan mengklarifikasi, menyusun 15 section, dan menandai asumsi.
            </p>
            <Link href="/projects/new" className="pf-btn pf-btn-primary text-xs">
              + Buat proyek pertama
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {items.map((p) => {
              const s = STATUS[p.status] ?? STATUS.ide;
              return (
                <Link
                  key={p.id}
                  href={`/projects/${p.slug}`}
                  className="pf-card block p-4 transition-all hover:border-[#3d3d4d] hover:shadow-[0_4px_20px_rgba(0,0,0,0.3)] group"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`pf-chip !border-0 ${s.cls}`}>{s.label}</span>
                    <span className="pf-chip">{p.output_language}</span>
                    {p.kind === "feature" && (
                      <span className="pf-chip bg-[rgba(56,189,248,0.15)] text-sky-300 !border-0">fitur baru</span>
                    )}
                    {p.kind === "change" && (
                      <span className="pf-chip bg-[rgba(245,158,11,0.12)] text-amber-300 !border-0">perubahan</span>
                    )}
                    {p.source_project_id && p.kind !== "feature" && p.kind !== "change" && (
                      <span className="pf-chip bg-[rgba(168,85,247,0.15)] text-purple-300 !border-0">clone</span>
                    )}
                    {p.has_design_md && (
                      <span className="pf-chip bg-[rgba(16,185,129,0.12)] text-emerald-300 !border-0" title="DESIGN.md tersedia">design</span>
                    )}
                    {((p.export_count_paste ?? 0) + (p.export_count_commit ?? 0)) > 0 && (
                      <span
                        className="pf-chip tabular-nums"
                        title={`Export: ${p.export_count_paste ?? 0} paste, ${p.export_count_commit ?? 0} commit`}
                      >
                        ↗ {(p.export_count_paste ?? 0) + (p.export_count_commit ?? 0)}
                      </span>
                    )}
                    <span className="ml-auto text-[11px] text-[color:var(--muted)] tabular-nums">
                      {new Date(p.updated_at).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}
                    </span>
                  </div>
                  <h2 className="font-semibold text-sm mb-1 group-hover:text-[color:var(--accent-hover)] transition-colors">
                    {p.name}
                  </h2>
                  <p className="text-xs text-[color:var(--muted)] line-clamp-2 leading-relaxed">{p.idea_snippet}</p>
                  <div className="mt-2 pt-2 border-t flex justify-end" style={{ borderColor: "var(--border)" }}>
                    {confirmDel === p.slug ? (
                      <span className="flex items-center gap-2 text-[11px]">
                        <span className="text-[color:var(--amber)]">Hapus proyek ini beserta semua versinya?</span>
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            deleteProject(p.slug);
                          }}
                          className="rounded px-2 py-1 font-semibold text-white transition-colors"
                          style={{ background: "var(--red)" }}
                        >
                          Ya, hapus
                        </button>
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setConfirmDel(null);
                          }}
                          className="rounded px-2 py-1 border border-[color:var(--border)] text-[color:var(--muted)] hover:text-white"
                        >
                          Batal
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setConfirmDel(p.slug);
                        }}
                        title="Hapus proyek"
                        className="text-[11px] text-[color:var(--muted)] hover:text-[color:var(--red)] opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        🗑 Hapus
                      </button>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
