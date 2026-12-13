/**
 * Token session berbasis HMAC-SHA256 (Web Crypto API — kompatibel Edge Middleware & Node.js).
 * Tidak menyimpan plaintext APP_PASSWORD di cookie.
 */
export async function makeSessionToken(password: string): Promise<string> {
  const secret = `${process.env.ENCRYPTION_KEY ?? "prdforge-default-salt"}:${password}`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("forge:session:v2"));
  const bytes = new Uint8Array(sig);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
