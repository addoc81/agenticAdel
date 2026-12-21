import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/db/supabase-server";
import { loadStored, storeUpload } from "@/lib/db/documents";
import { extractDocument } from "@/lib/extraction/extract";
import { toDrafts } from "@/lib/extraction/toDrafts";
import { localDate } from "@/lib/domain/time";
import { DEFAULT_SETTINGS } from "@/lib/domain/types";

export const maxDuration = 120;

/** Importe un document (fichier envoyé, ou document déjà stocké via { documentId }) et renvoie les brouillons à valider. */
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  const userId = auth.user.id;

  let stored: { documentId: string; mimeType: Parameters<typeof extractDocument>[0]["mimeType"]; bytes: Buffer };
  if (req.headers.get("content-type")?.includes("application/json")) {
    const { documentId } = (await req.json()) as { documentId?: string };
    if (!documentId) return NextResponse.json({ error: "Document manquant." }, { status: 400 });
    const r = await loadStored(sb, documentId);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 404 });
    stored = { documentId, ...r };
  } else {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });
    const r = await storeUpload(sb, userId, file);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    stored = r;
  }

  const { data: settings } = await sb.from("settings").select("timezone").maybeSingle();
  const today = localDate(new Date().toISOString(), settings?.timezone ?? DEFAULT_SETTINGS.timezone);
  const result = await extractDocument({ bytes: stored.bytes, mimeType: stored.mimeType }, today);
  if (!result.ok) return NextResponse.json({ documentId: stored.documentId, error: result.error }, { status: 422 });
  return NextResponse.json({ documentId: stored.documentId, drafts: toDrafts(result.extraction) });
}
