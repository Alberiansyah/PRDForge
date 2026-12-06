import crypto from "node:crypto";

const KEY = Buffer.from(process.env.ENCRYPTION_KEY ?? "", "hex");
if (KEY.length !== 32) {
  throw new Error("ENCRYPTION_KEY env harus hex 64 karakter (32 byte)");
}

export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64")}.${tag.toString("base64")}.${enc.toString("base64")}`;
}

export function decrypt(packed: string): string {
  const [v, ivB, tagB, encB] = packed.split(".");
  if (v !== "v1" || !ivB || !tagB || !encB) throw new Error("Format terenkripsi tidak valid");
  const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(ivB, "base64"));
  decipher.setAuthTag(Buffer.from(tagB, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(encB, "base64")), decipher.final()]).toString("utf8");
}

export const uuid = () => crypto.randomUUID();
