// Signing rules shared by anything that collects signatures (agreements today). Kept apart from the agreement
// module so another proof of identity (emailed OTP, sign links) can be added here without changing it.
import { createHash } from "node:crypto";
import type { Prisma, SignatoryParty, SignatureMethod } from "../generated/prisma/client";
import { newStorageKey, sniffMime, storage } from "./storage";

export type { SignatureMethod };

/** SHA-256 (hex) of the exact text that was sent for signature. */
export const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** True when the frozen text still hashes to the value recorded at send: anything edited since fails. */
export const contentIntact = (html: string | null, hash: string | null): boolean => !!html && !!hash && sha256(html) === hash;

/** Customer signatories sign first (by order), then Omsons. */
export const SIGNING_ORDER: readonly SignatoryParty[] = ["CUSTOMER", "OMSONS"];

/** The signatory whose turn it is, or null when everyone has signed. */
export function currentTurn<T extends { party: SignatoryParty; order: number; signedAt: Date | null }>(rows: readonly T[]): T | null {
  const queue = [...rows].sort((a, b) => SIGNING_ORDER.indexOf(a.party) - SIGNING_ORDER.indexOf(b.party) || a.order - b.order);
  return queue.find((r) => !r.signedAt) ?? null;
}

/**
 * Proof that the person signing is the signatory. Today only the logged-in user named on the block may sign;
 * an OTP or sign-link proof would be a second variant checked here.
 */
export type SignerProof = { kind: "SESSION"; userId: string };
export const proves = (proof: SignerProof, signatory: { userId: string }) => proof.userId === signatory.userId;

const MAX_IMAGE_BYTES = 1024 * 1024;
const MIN_W = 40;
const MIN_H = 15;

/**
 * data:image/png;base64,… → PNG bytes. Rejects anything that isn't a PNG, is too large, or is smaller than a
 * real signature (the pad trims to the strokes, so a dot or a tick comes out tiny).
 */
export function parseSignatureImage(dataUrl: string): { ok: true; bytes: Uint8Array } | { ok: false; error: string } {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { ok: false, error: "Draw or type your signature and try again." };
  const bytes = new Uint8Array(Buffer.from(m[1], "base64"));
  if (bytes.byteLength > MAX_IMAGE_BYTES) return { ok: false, error: "The signature image is too large. Clear it and sign again." };
  if (sniffMime(bytes, ["image/png"]) !== "image/png" || bytes.byteLength < 24) {
    return { ok: false, error: "Draw or type your signature and try again." };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16); // IHDR
  const height = view.getUint32(20);
  if (width < MIN_W || height < MIN_H) return { ok: false, error: "That signature is too small. Sign across more of the box." };
  return { ok: true, bytes };
}

/** Writes the PNG to storage (never the DB). Do this before the transaction; record it inside with recordSignatureFile. */
export async function storeSignatureImage(bytes: Uint8Array): Promise<string> {
  const key = newStorageKey("image/png");
  await storage.put(key, bytes, "image/png");
  return key;
}

export function recordSignatureFile(tx: Prisma.TransactionClient, storageKey: string, size: number, userId: string, method: SignatureMethod) {
  return tx.uploadedFile.create({
    data: { storageKey, originalName: `signature-${method.toLowerCase()}.png`, mimeType: "image/png", size, uploadedById: userId },
    select: { id: true },
  });
}
