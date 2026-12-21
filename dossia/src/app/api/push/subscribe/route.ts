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
  // Un même appareil peut avoir été rattaché à un autre compte : on le retire d'abord de ce compte-ci seulement.
  await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  const { error } = await sb.from("push_subscriptions").insert({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth });
  if (error) return NextResponse.json({ error: "Impossible d'activer les notifications sur cet appareil." }, { status: 409 });
  return NextResponse.json({ ok: true });
}
