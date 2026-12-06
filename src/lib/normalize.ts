/** Normalisasi 1 pertanyaan hasil LLM: tipe valid, opsi object {label, recommended}, choice tepat 1 rekomendasi. */
export function normalizeQ(x: {
  question?: unknown;
  type?: unknown;
  context_note?: unknown;
  options?: unknown;
}) {
  const type = x.type === "choice" || x.type === "multi" ? x.type : "text";
  let options: { label: string; recommended: boolean }[] = (Array.isArray(x.options) ? x.options : [])
    .map((o: unknown) => {
      if (typeof o === "string" && o.trim()) return { label: o.trim(), recommended: false };
      if (o && typeof o === "object" && typeof (o as { label?: unknown }).label === "string" && (o as { label: string }).label.trim()) {
        return { label: (o as { label: string }).label.trim(), recommended: Boolean((o as { recommended?: unknown }).recommended) };
      }
      return null;
    })
    .filter(Boolean) as { label: string; recommended: boolean }[];
  if (type === "choice" && options.length) {
    // tepat satu rekomendasi (fallback: opsi pertama)
    const pick = Math.max(options.findIndex((o) => o.recommended), 0);
    options = options.map((o, i) => ({ ...o, recommended: i === pick }));
  } else if (type === "multi") {
    options = options.map((o) => ({ ...o, recommended: Boolean(o.recommended) }));
    if (!options.some((o) => o.recommended) && options.length) options[0].recommended = true;
  } else {
    options = [];
  }
  return { type, options };
}
