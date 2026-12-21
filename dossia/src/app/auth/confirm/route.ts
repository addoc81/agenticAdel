import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/db/supabase-server";

/** Lien reçu par e-mail (invitation ou mot de passe oublié) : ouvre la session puis demande un mot de passe. */
export async function GET(req: NextRequest) {
  const tokenHash = req.nextUrl.searchParams.get("token_hash");
  const type = req.nextUrl.searchParams.get("type") as EmailOtpType | null;
  if (tokenHash && type) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL("/connexion/mot-de-passe", req.url));
  }
  return NextResponse.redirect(new URL("/connexion?erreur=lien", req.url));
}
