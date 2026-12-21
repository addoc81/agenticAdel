import { FILE_ERRORS, MAX_FILE_BYTES } from "./file";

/** Taille maximale réellement envoyée au serveur. */
export const UPLOAD_LIMIT_BYTES = MAX_FILE_BYTES;

const COMPRESSIBLE = new Set(["image/jpeg", "image/png", "image/webp"]);

export type UploadPlan = { action: "send" } | { action: "compress" } | { action: "error"; message: string };

/** Décide, avant tout envoi, quoi faire d'un fichier choisi ou partagé. */
export function uploadPlan(f: { type: string; size: number }): UploadPlan {
  if (f.size <= UPLOAD_LIMIT_BYTES) return { action: "send" };
  if (COMPRESSIBLE.has(f.type)) return { action: "compress" };
  return { action: "error", message: FILE_ERRORS.size };
}

/** Message d'erreur à afficher pour une réponse non réussie de /api/extract (qui peut ne pas être du JSON). */
export function errorFromResponse(status: number, text: string): string {
  if (status === 413) return FILE_ERRORS.size;
  try {
    const json = JSON.parse(text) as { error?: string };
    if (json.error) return json.error;
  } catch {
    /* réponse non JSON (page d'erreur de l'hébergeur) */
  }
  return "L’analyse a échoué. Réessayez dans un instant.";
}

/** Réduit une photo (navigateur uniquement) : côté le plus long ≤ 2400 px, JPEG, jusqu'à passer sous la limite. */
export async function compressImage(file: File): Promise<File | null> {
  const bitmap = await createImageBitmap(file);
  for (const [maxSide, quality] of [[2400, 0.85], [1800, 0.75], [1400, 0.7]] as const) {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (blob && blob.size <= UPLOAD_LIMIT_BYTES) {
      return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
    }
  }
  return null;
}
