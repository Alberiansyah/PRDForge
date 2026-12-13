"use client";

export interface QuestionOption {
  label: string;
  recommended: boolean;
}

export interface QuestionModalItem {
  no: number;
  question: string;
  context_note: string | null;
  type: "choice" | "multi" | "text";
  options: QuestionOption[];
  answer: string | null;
}

export function isQuestionAnswered(a: string | null): boolean {
  const t = (a ?? "").trim();
  return Boolean(t) && t !== "Lainnya:";
}

export default function QuestionModal({
  title,
  subtitle,
  items,
  loading,
  error,
  saving,
  submitLabel,
  footerHint,
  showProgress,
  onChange,
  onClose,
  onSubmit,
}: {
  title: string;
  subtitle: string;
  items: QuestionModalItem[];
  loading?: boolean;
  error?: string;
  saving?: boolean;
  submitLabel: string;
  footerHint: string;
  showProgress?: boolean;
  onChange: (items: QuestionModalItem[]) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const answered = items.filter((c) => isQuestionAnswered(c.answer)).length;
  const setAnswer = (no: number, v: string | null) =>
    onChange(items.map((x) => (x.no === no ? { ...x, answer: v } : x)));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="pf-card w-full max-w-3xl flex flex-col overflow-hidden"
        style={{ maxHeight: "92vh", boxShadow: "0 24px 80px rgba(0,0,0,0.6)" }}
      >
        <div className="flex items-center gap-3 px-6 py-4 border-b shrink-0" style={{ borderColor: "var(--border)" }}>
          <div>
            <h2 className="text-base font-bold">{title}</h2>
            <p className="text-xs text-[color:var(--muted)]">{subtitle}</p>
          </div>
          <button onClick={onClose} className="pf-btn pf-btn-ghost ml-auto px-2 text-lg" title="Tutup (Esc)">
            ✕
          </button>
        </div>

        {showProgress && (
          <div className="px-6 pt-4 shrink-0">
            <div className="flex items-center gap-3 mb-2">
              <div className="pf-bar flex-1">
                <div style={{ width: `${items.length ? (answered / items.length) * 100 : 0}%` }} />
              </div>
              <span className="text-xs text-[color:var(--muted)] tabular-nums shrink-0">
                {answered}/{items.length} terjawab
              </span>
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-auto px-6 py-4 space-y-5">
          {loading && (
            <div className="flex flex-col items-center justify-center py-12 gap-3 text-[color:var(--muted)]">
              <span className="animate-spin text-2xl">◌</span>
              <p className="text-sm">AI menyiapkan pilihan jawaban…</p>
            </div>
          )}
          {!loading && error && (
            <p className="text-xs rounded-lg px-3 py-2 mb-1" style={{ background: "rgba(239,68,68,0.08)", color: "var(--amber)" }}>
              {error} — lanjutkan dengan jawaban manual di bawah.
            </p>
          )}
          {!loading &&
            items.map((q) => {
              const isOther = q.answer !== null && q.answer !== "" && !q.options.some((o) => o.label === q.answer);
              const selectedMulti = (q.answer ?? "").split(" | ").filter(Boolean);
              const done = isQuestionAnswered(q.answer);
              return (
                <div
                  key={q.no}
                  className="rounded-xl p-4 border transition-colors"
                  style={{
                    background: done ? "rgba(16,185,129,0.04)" : "var(--surface-2)",
                    borderColor: done ? "rgba(16,185,129,0.25)" : "var(--border)",
                  }}
                >
                  <div className="flex items-start gap-3 mb-1">
                    <span
                      className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mt-0.5"
                      style={{ background: done ? "var(--green)" : "#2b2b38", color: done ? "#fff" : "var(--muted)" }}
                    >
                      {done ? "✓" : q.no}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold leading-relaxed">{q.question}</p>
                      {q.context_note && <p className="text-xs text-[color:var(--muted)] mt-1 leading-relaxed">{q.context_note}</p>}
                    </div>
                    {q.type !== "text" && (
                      <span className="pf-chip shrink-0 ml-auto" title={q.type === "choice" ? "Pilih satu" : "Boleh pilih beberapa"}>
                        {q.type === "choice" ? "pilih 1" : "pilih beberapa"}
                      </span>
                    )}
                  </div>

                  {q.options.length > 0 && (
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((o) => {
                        const checked = q.type === "multi" ? selectedMulti.includes(o.label) : q.answer === o.label;
                        return (
                          <button
                            key={o.label}
                            type="button"
                            onClick={() => {
                              if (q.type === "multi") {
                                const next = checked ? selectedMulti.filter((x) => x !== o.label) : [...selectedMulti, o.label];
                                setAnswer(q.no, next.join(" | "));
                              } else {
                                setAnswer(q.no, checked ? "" : o.label);
                              }
                            }}
                            className="text-left rounded-lg px-3 py-2.5 border text-sm transition-all flex items-start gap-2"
                            style={{
                              borderColor: checked ? "var(--accent)" : "var(--border)",
                              background: checked ? "rgba(99,102,241,0.12)" : "var(--surface)",
                              boxShadow: checked ? "0 0 0 1px var(--accent)" : "none",
                            }}
                          >
                            <span className="shrink-0 mt-0.5 w-4 flex justify-center" style={{ color: checked ? "var(--accent-hover)" : "var(--muted)" }}>
                              {q.type === "multi" ? (checked ? "☑" : "☐") : checked ? "●" : "○"}
                            </span>
                            <span className="min-w-0">
                              {o.recommended && (
                                <span className="text-[color:var(--amber)] mr-1" title="Rekomendasi AI — pilihan paling aman">
                                  ★
                                </span>
                              )}
                              {o.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.options.length > 0 && (
                    <div className="mt-2">
                      <button
                        type="button"
                        onClick={() => setAnswer(q.no, isOther ? "" : "Lainnya: ")}
                        className="text-xs rounded-lg px-3 py-2 border border-dashed transition-colors flex items-center gap-2"
                        style={{
                          borderColor: isOther ? "var(--accent)" : "var(--border)",
                          color: isOther ? "var(--text)" : "var(--muted)",
                          background: isOther ? "rgba(99,102,241,0.08)" : "transparent",
                        }}
                      >
                        <span style={{ color: isOther ? "var(--accent-hover)" : "var(--muted)" }}>{isOther ? "●" : "○"}</span>
                        ✎ Lainnya — tulis sendiri
                      </button>
                      {isOther && (
                        <input
                          value={(q.answer ?? "").replace(/^Lainnya:\s*/, "")}
                          onChange={(e) => setAnswer(q.no, `Lainnya: ${e.target.value}`)}
                          autoFocus
                          placeholder="mis. hybrid — web dulu, mobile menyusul…"
                          className="pf-input mt-2"
                        />
                      )}
                    </div>
                  )}

                  {q.options.length === 0 && (
                    <textarea
                      value={q.answer ?? ""}
                      onChange={(e) => setAnswer(q.no, e.target.value)}
                      rows={2}
                      placeholder="Ketik jawaban — kosong = AI memakai [asumsi]"
                      className="pf-input mt-3"
                    />
                  )}
                </div>
              );
            })}
        </div>

        <div className="flex items-center gap-3 px-6 py-4 border-t shrink-0" style={{ borderColor: "var(--border)" }}>
          <p className="text-xs text-[color:var(--muted)]">{footerHint}</p>
          <div className="ml-auto flex gap-2">
            <button onClick={onClose} className="pf-btn text-sm">
              Tutup
            </button>
            <button onClick={onSubmit} disabled={saving || loading} className="pf-btn pf-btn-primary text-sm">
              {submitLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
