import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/** File bytes by key. Local disk today; an S3/Cloudinary adapter implements the same two calls. */
export interface Storage {
  put(key: string, data: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<Uint8Array>;
}

// turbopackIgnore: runtime data directory, not part of the build output.
const ROOT = path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.UPLOAD_DIR ?? "storage/uploads");

function diskPath(key: string): string {
  const p = path.resolve(/* turbopackIgnore: true */ ROOT, key);
  if (!p.startsWith(ROOT + path.sep)) throw new Error("Invalid storage key");
  return p;
}

// ponytail: local disk only; on serverless/multi-instance hosting, swap in an S3 or Cloudinary Storage.
export const storage: Storage = {
  async put(key, data) {
    const p = diskPath(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, data, { flag: "wx" }); // never overwrite
  },
  get: (key) => readFile(diskPath(key)),
};

const EXT = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
} as const;
export type AllowedMime = keyof typeof EXT;

const DOCUMENTS_AND_IMAGES: readonly AllowedMime[] = ["application/pdf", "image/jpeg", "image/png"];

/**
 * Type from the file's bytes, so a renamed .exe can't pass as a PDF. Returns null unless the type is in
 * `allowed` (PDF, JPG and PNG by default; Word files only when a caller asks for them).
 */
export function sniffMime(bytes: Uint8Array, allowed: readonly AllowedMime[] = DOCUMENTS_AND_IMAGES): AllowedMime | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  let mime: AllowedMime | null = null;
  if (starts(0x25, 0x50, 0x44, 0x46)) mime = "application/pdf"; // %PDF
  else if (starts(0xff, 0xd8, 0xff)) mime = "image/jpeg";
  else if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) mime = "image/png";
  else if (starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1) &&
      Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).includes(Buffer.from("WordDocument\0", "utf16le"))) {
    mime = "application/msword";
  } else if (starts(0x50, 0x4b, 0x03, 0x04) &&
      Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).includes("word/document.xml") &&
      Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).includes("[Content_Types].xml")) {
    mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"; // zip with a word/ part
  }
  return mime && allowed.includes(mime) ? mime : null;
}

export function newStorageKey(mime: AllowedMime): string {
  const d = new Date();
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}${EXT[mime]}`;
}

const sign = (payload: string) => {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(payload).digest("base64url");
};

/** Short-lived link to an UploadedFile, served by /api/uploads. Only create it after a scope check. */
export function signedUrl(fileId: string, ttlSeconds = 600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return `/api/uploads?${new URLSearchParams({ id: fileId, exp: String(exp), sig: sign(`${fileId}.${exp}`) })}`;
}

export function verifySignedUrl(id: string, exp: string, sig: string): boolean {
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return false;
  const expected = Buffer.from(sign(`${id}.${exp}`));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
