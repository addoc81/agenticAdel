import { expect, test } from "vitest";
import { runReminders, type CronDeps } from "@/lib/push/cron";
import { DEFAULT_SETTINGS } from "@/lib/domain/types";
import { appt, snap } from "../domain/fixtures";

function deps(over: Partial<CronDeps> = {}) {
  const claimed = new Set<string>();
  const sentBodies: string[] = [];
  const deleted: string[] = [];
  const d: CronDeps = {
    users: async () => [{
      userId: "u1", settings: DEFAULT_SETTINGS, snapshot: snap({ appointments: [appt({ location: "Préfecture" })] }),
      targets: [{ id: "s1", endpoint: "e", p256dh: "k", auth: "a" }], alreadySent: new Set(),
    }],
    claim: async (_u, keys) => keys.filter((k) => !claimed.has(k) && claimed.add(k)),
    sender: async (_t, body) => { sentBodies.push(body); },
    deleteSubscriptions: async (ids) => { deleted.push(...ids); },
    ...over,
  };
  return { d, sentBodies, deleted };
}

test("envoie le rappel de la veille une seule fois même si la tâche tourne deux fois", async () => {
  const { d, sentBodies } = deps();
  const now = "2027-02-09T23:02:00.000Z";
  expect(await runReminders(d, now)).toEqual({ users: 1, sent: 1 });
  expect(await runReminders(d, now)).toEqual({ users: 1, sent: 0 });
  expect(JSON.parse(sentBodies[0]).body).toBe("09:30 — Préfecture");
});

test("les abonnements expirés sont supprimés", async () => {
  const { d, deleted } = deps({ sender: async () => { throw Object.assign(new Error(), { statusCode: 410 }); } });
  await runReminders(d, "2027-02-09T23:02:00.000Z");
  expect(deleted).toEqual(["s1"]);
});

test("un utilisateur en erreur n'empêche pas les autres", async () => {
  const { d } = deps();
  const base = await d.users();
  d.users = async () => [{ ...base[0], userId: "casse", snapshot: null as never }, base[0]];
  expect((await runReminders(d, "2027-02-09T23:02:00.000Z")).sent).toBe(1);
});

test("un échec d'envoi temporaire libère la clé : le rappel repart au passage suivant", async () => {
  let fail = true;
  const released: string[] = [];
  const { d, sentBodies } = deps({
    sender: async (_t, body) => { if (fail) throw Object.assign(new Error(), { statusCode: 503 }); sentBodies.push(body); },
  });
  const claimed = new Set<string>();
  d.claim = async (_u, keys) => keys.filter((k) => !claimed.has(k) && claimed.add(k));
  d.release = async (_u, keys) => { released.push(...keys); keys.forEach((k) => claimed.delete(k)); };
  const now = "2027-02-09T23:02:00.000Z";
  expect(await runReminders(d, now)).toEqual({ users: 1, sent: 0 });
  expect(released).toHaveLength(1);
  fail = false;
  expect(await runReminders(d, "2027-02-09T23:07:00.000Z")).toEqual({ users: 1, sent: 1 });
});

test("un appareil simplement expiré ne relance pas l'envoi en boucle", async () => {
  const released: string[] = [];
  const { d } = deps({ sender: async () => { throw Object.assign(new Error(), { statusCode: 410 }); } });
  d.release = async (_u, keys) => { released.push(...keys); };
  await runReminders(d, "2027-02-09T23:02:00.000Z");
  expect(released).toEqual([]);
});
