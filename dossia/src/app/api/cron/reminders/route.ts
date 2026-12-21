import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/db/supabase-admin";
import { loadSettings, loadSnapshot } from "@/lib/db/repo";
import { runReminders, type CronUser } from "@/lib/push/cron";
import { webPushSender, type PushTarget } from "@/lib/push/send";

export const maxDuration = 60;

/** Appelé toutes les 5 minutes : envoie les rappels arrivés à échéance. */
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }
  const sb = supabaseAdmin();
  const since = new Date(Date.now() - 48 * 3_600_000).toISOString();

  const result = await runReminders(
    {
      users: async () => {
        const { data: subs } = await sb.from("push_subscriptions").select("id,user_id,endpoint,p256dh,auth");
        const byUser = new Map<string, PushTarget[]>();
        for (const s of subs ?? []) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
        const users: CronUser[] = [];
        for (const [userId, targets] of byUser) {
          const [snapshot, settings, sent] = await Promise.all([
            loadSnapshot(sb, userId),
            loadSettings(sb, userId),
            sb.from("sent_notifications").select("key").eq("user_id", userId).gte("sent_at", since),
          ]);
          users.push({ userId, settings, snapshot, targets, alreadySent: new Set((sent.data ?? []).map((r) => r.key)) });
        }
        return users;
      },
      claim: async (userId, keys) => {
        const { data } = await sb
          .from("sent_notifications")
          .upsert(keys.map((key) => ({ user_id: userId, key })), { onConflict: "user_id,key", ignoreDuplicates: true })
          .select("key");
        return (data ?? []).map((r) => r.key);
      },
      release: async (userId, keys) => {
        await sb.from("sent_notifications").delete().eq("user_id", userId).in("key", keys);
      },
      sender: await webPushSender(),
      deleteSubscriptions: async (ids) => {
        await sb.from("push_subscriptions").delete().in("id", ids);
      },
    },
    new Date().toISOString(),
  );

  // Ménage : l'historique des envois de plus de 30 jours ne sert plus.
  await sb.from("sent_notifications").delete().lt("sent_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
  return NextResponse.json(result);
}
