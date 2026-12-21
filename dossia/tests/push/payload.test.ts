import { describe, expect, test } from "vitest";
import { toPayload } from "@/lib/push/payload";
import { DEFAULT_SETTINGS } from "@/lib/domain/types";
import type { ScheduledNotification } from "@/lib/domain/reminders";

const S = DEFAULT_SETTINGS;
const veille: ScheduledNotification = {
  key: "veille:a1:2027-02-10T13:30:00.000Z", kind: "veille", fireAt: "2027-02-09T23:00:00.000Z", refType: "appointment", refId: "a1",
  appointment: { title: "Renouvellement titre de séjour", startsAt: "2027-02-10T13:30:00.000Z", location: "Préfecture" },
  piecesToPrepare: ["Passeport"],
};

describe("mode discret (par défaut)", () => {
  test("veille : heure et lieu seulement, sans pièce ni titre", () => {
    const p = toPayload(veille, S);
    expect(p).toEqual({ title: "Rendez-vous demain", body: "09:30 — Préfecture", url: "/agenda", tag: veille.key });
    expect(p.body).not.toContain("Passeport");
    expect(p.body).not.toContain("séjour");
  });
  test("veille sans lieu : « Rendez-vous », jamais le titre (il peut être médical)", () => {
    expect(toPayload({ ...veille, appointment: { ...veille.appointment!, location: null } }, S).body).toBe("09:30 — Rendez-vous");
  });
  test("rendez-vous sur la journée : pas d'heure « 00:00 »", () => {
    const allDay = { ...veille, appointment: { ...veille.appointment!, startsAt: "2027-02-10T04:00:00.000Z", allDay: true } };
    expect(toPayload(allDay, S).body).toBe("Toute la journée — Préfecture");
    expect(toPayload({ ...allDay, kind: "perso", key: "p" }, S).body).toBe("10/02");
  });
  test("résumé du matin", () => {
    const n: ScheduledNotification = { key: "digest:2027-02-10", kind: "digest_matin", fireAt: "x", refType: "digest", refId: "2027-02-10",
      items: [{ title: "RDV", time: "09:30", type: "appointment" }, { title: "Tâche A", time: null, type: "task" }, { title: "Tâche B", time: null, type: "task" }] };
    expect(toPayload(n, S)).toMatchObject({ title: "Votre journée", body: "1 rendez-vous, 2 tâche(s) importante(s)", url: "/" });
  });
  test("J-7", () => {
    expect(toPayload({ ...veille, kind: "j_moins_7", key: "j7" }, S)).toMatchObject({ title: "Dans 7 jours", body: "10/02 — Préfecture" });
  });
  test("relance de dossier", () => {
    expect(toPayload({ key: "r", kind: "relance_dossier", fireAt: "x", refType: "dossier", refId: "d1", items: [{ title: "Passeport", time: null }] }, S))
      .toEqual({ title: "Relance à faire", body: "Un dossier attend une action", url: "/dossiers/d1", tag: "r" });
  });
  test("rappel personnalisé", () => {
    expect(toPayload({ ...veille, kind: "perso", key: "p" }, S)).toMatchObject({ title: "Rappel", body: "10/02 09:30" });
  });
});

test("mode détaillé : titre et pièces à préparer", () => {
  const p = toPayload(veille, { ...S, notificationDetail: true });
  expect(p.body).toContain("Renouvellement titre de séjour");
  expect(p.body).toContain("À préparer : Passeport");
});
