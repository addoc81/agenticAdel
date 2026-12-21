import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/db/supabase-server";

/** Enregistre l'abonnement aux notifications de cet appareil. */
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const sub = (await req.json()) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!sub.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys?.auth) {
    return NextResponse.json({ error: "Abonnement invalide." }, { status: 400 });
  }
  // Un appareil n'appartient qu'à un compte : s'il était rattaché à un autre, il lui est retiré (0003_rpc.sql).
  const { error } = await sb.rpc("claim_push_subscription", { p_endpoint: sub.endpoint, p_p256dh: sub.keys.p256dh, p_auth: sub.keys.auth });
  if (error) return NextResponse.json({ error: "Impossible d'activer les notifications sur cet appareil." }, { status: 409 });
  return NextResponse.json({ ok: true });
}

/** Déconnexion : cet appareil ne reçoit plus les rappels du compte. */
export async function DELETE(req: NextRequest) {
  const sb = await supabaseServer();
  const { endpoint } = (await req.json().catch(() => ({}))) as { endpoint?: string };
  if (endpoint) await sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
  return NextResponse.json({ ok: true });
}
