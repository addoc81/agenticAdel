import { dueNow, type Snapshot } from "@/lib/domain/reminders";
import type { Settings } from "@/lib/domain/types";
import { toPayload } from "./payload";
import { sendToAll, type PushTarget, type Sender } from "./send";

export interface CronUser { userId: string; settings: Settings; snapshot: Snapshot; targets: PushTarget[]; alreadySent: Set<string> }

export interface CronDeps {
  users: () => Promise<CronUser[]>;
  /** Réserve les clés (insert … on conflict do nothing) et renvoie celles réellement réservées : évite tout double envoi. */
  claim: (userId: string, keys: string[]) => Promise<string[]>;
  /** Rend des clés réservées dont l'envoi a échoué, pour qu'un prochain passage réessaie (tant que < 12 h). */
  release?: (userId: string, keys: string[]) => Promise<void>;
  sender: Sender;
  deleteSubscriptions: (ids: string[]) => Promise<void>;
}

export async function runReminders(deps: CronDeps, nowUtc: string): Promise<{ users: number; sent: number }> {
  const users = await deps.users();
  let sent = 0;
  for (const u of users) {
    try {
      const due = dueNow(u.snapshot, u.settings, nowUtc, u.alreadySent);
      if (!due.length) continue;
      const claimed = new Set(await deps.claim(u.userId, due.map((n) => n.key)));
      for (const n of due.filter((x) => claimed.has(x.key))) {
        const r = await sendToAll(u.targets, toPayload(n, u.settings), deps.sender);
        sent += r.sent > 0 ? 1 : 0;
        // Aucun appareil n'a reçu, pour une autre raison qu'un abonnement expiré : on réessaiera.
        if (r.sent === 0 && r.expiredIds.length < u.targets.length) await deps.release?.(u.userId, [n.key]);
        if (r.expiredIds.length) {
          await deps.deleteSubscriptions(r.expiredIds);
          u.targets = u.targets.filter((t) => !r.expiredIds.includes(t.id));
        }
      }
    } catch (err) {
      console.error("Rappels : erreur pour un utilisateur", err);
    }
  }
  return { users: users.length, sent };
}
