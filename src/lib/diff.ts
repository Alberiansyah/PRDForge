/** Diff level baris sederhana via LCS. Output: [{ line, type: add|del|same }] (perspektif b vs a). */
export function diffLines(a: string, b: string): { line: string; type: "add" | "del" | "same" }[] {
  const A = a.split("\n");
  const B = b.split("\n");
  const n = A.length;
  const m = B.length;
  // LCS table (batasi ukuran dokumen ekstrem agar memori aman)
  if (n * m > 25_000_000) {
    // fallback: tampilkan sebagai ganti penuh
    return [
      ...A.map((line) => ({ line, type: "del" as const })),
      ...B.map((line) => ({ line, type: "add" as const })),
    ];
  }
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: { line: string; type: "add" | "del" | "same" }[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      out.push({ line: B[j], type: "same" });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ line: A[i], type: "del" });
      i++;
    } else {
      out.push({ line: B[j], type: "add" });
      j++;
    }
  }
  while (i < n) out.push({ line: A[i++], type: "del" });
  while (j < m) out.push({ line: B[j++], type: "add" });
  return out;
}
