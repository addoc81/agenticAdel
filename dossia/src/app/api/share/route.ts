import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/db/supabase-server";
import { storeUpload } from "@/lib/db/documents";

/** Cible du bouton « Partager » d'Android : enregistre le fichier puis ouvre l'écran d'import. */
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.redirect(new URL("/connexion", req.url), 303);

  const form = await req.formData();
  const file = form.getAll("file").find((f): f is File => f instanceof File);
  if (!file) return NextResponse.redirect(new URL("/importer?erreur=Aucun%20fichier%20re%C3%A7u.", req.url), 303);

  const r = await storeUpload(sb, auth.user.id, file);
  if (!r.ok) return NextResponse.redirect(new URL(`/importer?erreur=${encodeURIComponent(r.error)}`, req.url), 303);
  return NextResponse.redirect(new URL(`/importer?document=${r.documentId}`, req.url), 303);
}
