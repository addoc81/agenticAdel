import type { SupportedMime } from "./extract";

/** 4 Mo : sous la limite de requête de l'hébergeur (Vercel, 4,5 Mo) et des images acceptées par l'IA (5 Mo). */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;

export const FILE_ERRORS = {
  format: "Format non pris en charge. Utilisez un PDF ou une photo JPEG/PNG.",
  size: "Fichier trop volumineux (4 Mo maximum). Pour un PDF scanné, photographiez plutôt la page : Dossia réduit les photos automatiquement.",
  encrypted: "Ce PDF est protégé par un mot de passe. Enregistrez-le sans protection puis réessayez.",
  empty: "Le fichier est vide.",
} as const;

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((x, i) => b[offset + i] === x);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const contains = (b: Uint8Array, s: string) => Buffer.from(b).includes(s, 0, "latin1");

function sniff(head: Uint8Array): SupportedMime | null {
  if (startsWith(head, ascii("%PDF"))) return "application/pdf";
  if (startsWith(head, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (startsWith(head, ascii("RIFF")) && startsWith(head, ascii("WEBP"), 8)) return "image/webp";
  return null;
}

/** Vérifie un fichier d'après son contenu réel (premiers et derniers octets), pas son nom. */
export function validateFile(f: { name: string; type: string; size: number; head: Uint8Array; tail: Uint8Array }):
  { ok: true; mimeType: SupportedMime } | { ok: false; error: string } {
  if (f.size === 0 || f.head.length === 0) return { ok: false, error: FILE_ERRORS.empty };
  if (f.size > MAX_FILE_BYTES) return { ok: false, error: FILE_ERRORS.size };
  const mimeType = sniff(f.head);
  if (!mimeType) return { ok: false, error: FILE_ERRORS.format };
  if (mimeType === "application/pdf" && (contains(f.head, "/Encrypt") || contains(f.tail, "/Encrypt"))) {
    return { ok: false, error: FILE_ERRORS.encrypted };
  }
  return { ok: true, mimeType };
}

/** Lit l'en-tête (1024 octets) et la fin (2048 octets) d'un fichier reçu. */
export async function readEnds(file: Blob): Promise<{ head: Uint8Array; tail: Uint8Array }> {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 2048)).arrayBuffer());
  return { head, tail };
}
