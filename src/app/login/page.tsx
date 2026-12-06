"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    setBusy(false);
    if (res.ok) {
      router.push("/");
      router.refresh();
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Login gagal");
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[color:var(--accent)] shadow-[0_8px_24px_rgba(99,102,241,0.35)] mb-3">
            <span className="text-xl font-black text-white">P</span>
          </div>
          <h1 className="text-xl font-bold">PRDForge</h1>
          <p className="text-sm text-[color:var(--muted)] mt-1">Ide terstruktur → PRD siap eksekusi agent</p>
        </div>
        <form onSubmit={submit} className="pf-card p-6 space-y-4">
          <div>
            <label className="pf-label">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoFocus
              className="pf-input"
            />
            {error && <p className="mt-2 text-sm text-[color:var(--red)]">{error}</p>}
          </div>
          <button type="submit" disabled={busy} className="pf-btn pf-btn-primary w-full">
            {busy ? "Memeriksa…" : "Masuk"}
          </button>
        </form>
      </div>
    </main>
  );
}
