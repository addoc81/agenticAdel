import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readEnds, validateFile } from "@/lib/extraction/file";
import type { SupportedMime } from "@/lib/extraction/extract";

export const BUCKET = "documents";

/** Vérifie puis enregistre un fichier dans l'espace privé de l'utilisateur. Rien n'est stocké si le fichier est refusé. */
export async function storeUpload(sb: SupabaseClient, userId: string, file: File):
  Promise<{ ok: true; documentId: string; mimeType: SupportedMime; bytes: Buffer } | { ok: false; error: string }> {
  const { head, tail } = await readEnds(file);
  const check = validateFile({ name: file.name, type: file.type, size: file.size, head, tail });
  if (!check.ok) return check;

  const bytes = Buffer.from(await file.arrayBuffer());
  const safeName = (file.name || "document").replace(/[^\w.\-]+/g, "_").slice(-80);
  const path = `${userId}/${crypto.randomUUID()}-${safeName}`;
  const up = await sb.storage.from(BUCKET).upload(path, bytes, { contentType: check.mimeType, upsert: false });
  if (up.error) return { ok: false, error: "Le fichier n'a pas pu être enregistré. Réessayez." };

  const { data, error } = await sb
    .from("documents")
    .insert({ storage_path: path, file_name: file.name || safeName, mime_type: check.mimeType, size_bytes: file.size })
    .select("id")
    .single();
  if (error || !data) {
    await sb.storage.from(BUCKET).remove([path]);
    return { ok: false, error: "Le fichier n'a pas pu être enregistré. Réessayez." };
  }
  return { ok: true, documentId: data.id, mimeType: check.mimeType, bytes };
}

/** Relit un document déjà enregistré (ex. reçu via « Partager »). */
export async function loadStored(sb: SupabaseClient, documentId: string):
  Promise<{ ok: true; mimeType: SupportedMime; bytes: Buffer } | { ok: false; error: string }> {
  const { data: doc } = await sb.from("documents").select("storage_path, mime_type").eq("id", documentId).single();
  if (!doc) return { ok: false, error: "Document introuvable." };
  const dl = await sb.storage.from(BUCKET).download(doc.storage_path);
  if (dl.error || !dl.data) return { ok: false, error: "Document introuvable." };
  return { ok: true, mimeType: doc.mime_type as SupportedMime, bytes: Buffer.from(await dl.data.arrayBuffer()) };
}
