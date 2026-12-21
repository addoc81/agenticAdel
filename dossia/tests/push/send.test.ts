import { expect, test } from "vitest";
import { sendToAll, type PushTarget } from "@/lib/push/send";

const t = (id: string): PushTarget => ({ id, endpoint: `https://push/${id}`, p256dh: "k", auth: "a" });

test("abonnement expiré (410) supprimé, les autres reçoivent quand même", async () => {
  const r = await sendToAll([t("1"), t("2")], { title: "x" }, async (target) => {
    if (target.id === "1") throw Object.assign(new Error("gone"), { statusCode: 410 });
  });
  expect(r).toEqual({ sent: 1, expiredIds: ["1"] });
});

test("404 également considéré comme expiré", async () => {
  const r = await sendToAll([t("1")], {}, async () => { throw Object.assign(new Error("nf"), { statusCode: 404 }); });
  expect(r).toEqual({ sent: 0, expiredIds: ["1"] });
});

test("erreur 500 : ni envoyé ni supprimé, aucune exception", async () => {
  const r = await sendToAll([t("1")], {}, async () => { throw Object.assign(new Error("ko"), { statusCode: 500 }); });
  expect(r).toEqual({ sent: 0, expiredIds: [] });
});

test("le contenu envoyé est le JSON de la notification", async () => {
  const bodies: string[] = [];
  await sendToAll([t("1")], { title: "Votre journée" }, async (_t, body) => { bodies.push(body); });
  expect(JSON.parse(bodies[0])).toEqual({ title: "Votre journée" });
});
