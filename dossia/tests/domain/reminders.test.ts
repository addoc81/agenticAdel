import { describe, expect, test } from "vitest";
import { DEFAULT_SETTINGS, type Appointment, type Piece, type Task } from "@/lib/domain/types";
import { dueNow, scheduleForDay, type Snapshot } from "@/lib/domain/reminders";

const appt = (over: Partial<Appointment> = {}): Appointment => ({
  id: "a1", title: "Rendez-vous titre de séjour", startsAt: "2027-02-10T13:30:00.000Z", endsAt: null, allDay: false,
  location: "Préfecture", contact: null, notes: null, space: "perso", important: false,
  recurrence: null, dossierId: null, customReminders: [], ...over,
});
const task = (over: Partial<Task> = {}): Task => ({
  id: "t1", title: "Envoyer le formulaire", dueDate: "2027-02-01", priority: 1, important: true,
  category: null, status: "a_faire", space: "perso", appointmentId: null, dossierId: null, customReminders: [], ...over,
});
const snap = (over: Partial<Snapshot> = {}): Snapshot => ({ appointments: [], tasks: [], dossiers: [], pieces: [], ...over });
const S = DEFAULT_SETTINGS;

describe("rendez-vous du 10/02/2027 à 09:30 (Martinique)", () => {
  const s = snap({ appointments: [appt()] });

  test("rappel la veille à 19:00", () => {
    const v = scheduleForDay(s, S, "2027-02-09").find((n) => n.kind === "veille");
    expect(v?.fireAt).toBe("2027-02-09T23:00:00.000Z");
    expect(v?.appointment?.location).toBe("Préfecture");
  });

  test("résumé du matin à 07:00 le jour même", () => {
    const d = scheduleForDay(s, S, "2027-02-10").find((n) => n.kind === "digest_matin");
    expect(d?.fireAt).toBe("2027-02-10T11:00:00.000Z");
    expect(d?.items).toHaveLength(1);
  });

  test("aucun rappel « 1 h avant » : rien après 07:00 le jour même", () => {
    const later = scheduleForDay(s, S, "2027-02-10").filter((n) => n.fireAt > "2027-02-10T11:00:00.000Z");
    expect(later).toEqual([]);
  });

  test("pas de J-7 pour un rendez-vous ordinaire", () => {
    expect(scheduleForDay(s, S, "2027-02-03").filter((n) => n.kind === "j_moins_7")).toEqual([]);
  });
});

test("J-7 pour un rendez-vous important", () => {
  const n = scheduleForDay(snap({ appointments: [appt({ important: true })] }), S, "2027-02-03");
  expect(n.find((x) => x.kind === "j_moins_7")?.fireAt).toBe("2027-02-03T11:00:00.000Z");
});

test("J-7 pour une échéance de dossier", () => {
  const n = scheduleForDay(snap({ dossiers: [{ id: "d1", title: "Titre de séjour", type: "titre_sejour", stage: "preparation", nextStep: null, followUpDate: null, deadline: "2027-02-10", space: "perso" }] }), S, "2027-02-03");
  expect(n.some((x) => x.kind === "j_moins_7" && x.refId === "d1")).toBe(true);
});

test("la veille liste seulement les pièces encore à obtenir ou à vérifier", () => {
  const pieces: Piece[] = [
    { id: "p1", dossierId: "d1", label: "Passeport", status: "a_obtenir", source: "document", quote: "passeport", appointmentId: "a1" },
    { id: "p2", dossierId: "d1", label: "Photo", status: "recu", source: "document", quote: "photo", appointmentId: "a1" },
  ];
  const v = scheduleForDay(snap({ appointments: [appt()], pieces }), S, "2027-02-09").find((n) => n.kind === "veille");
  expect(v?.piecesToPrepare).toEqual(["Passeport"]);
});

describe("résumé du matin et tâches", () => {
  test("une tâche importante en retard apparaît", () => {
    const d = scheduleForDay(snap({ tasks: [task()] }), S, "2027-02-10").find((n) => n.kind === "digest_matin");
    expect(d?.items?.map((i) => i.title)).toEqual(["Envoyer le formulaire"]);
  });
  test("une tâche faite n'apparaît pas", () => {
    expect(scheduleForDay(snap({ tasks: [task({ status: "fait" })] }), S, "2027-02-10")).toEqual([]);
  });
  test("une tâche non importante n'apparaît jamais", () => {
    expect(scheduleForDay(snap({ tasks: [task({ important: false, dueDate: "2027-02-10" })] }), S, "2027-02-10")).toEqual([]);
  });
  test("journée vide : pas de résumé", () => {
    expect(scheduleForDay(snap(), S, "2027-02-10")).toEqual([]);
  });
});

test("fuseau Europe/Paris, passage à l'heure d'été : veille à 19:00 locale", () => {
  const s = snap({ appointments: [appt({ startsAt: "2027-03-29T08:00:00.000Z" })] });
  const v = scheduleForDay(s, { ...S, timezone: "Europe/Paris" }, "2027-03-28").find((n) => n.kind === "veille");
  expect(v?.fireAt).toBe("2027-03-28T17:00:00.000Z");
});

test("rendez-vous hebdomadaire : une clé de veille différente par occurrence", () => {
  const s = snap({ appointments: [appt({ recurrence: { freq: "weekly", interval: 1, until: null } })] });
  const k1 = scheduleForDay(s, S, "2027-02-09").find((n) => n.kind === "veille")?.key;
  const k2 = scheduleForDay(s, S, "2027-02-16").find((n) => n.kind === "veille")?.key;
  expect(k1).toBeTruthy();
  expect(k2).toBeTruthy();
  expect(k1).not.toBe(k2);
});

test("relance de dossier le jour prévu, sauf dossier clôturé", () => {
  const d = { id: "d1", title: "Passeport", type: "passeport" as const, stage: "attente" as const, nextStep: null, followUpDate: "2027-02-10", deadline: null, space: "perso" as const };
  expect(scheduleForDay(snap({ dossiers: [d] }), S, "2027-02-10").some((n) => n.kind === "relance_dossier")).toBe(true);
  expect(scheduleForDay(snap({ dossiers: [{ ...d, stage: "cloture" }] }), S, "2027-02-10")).toEqual([]);
});

test("rappel personnalisé J-3 et à une date précise", () => {
  const s = snap({ appointments: [appt({ customReminders: [{ kind: "offset_days", days: 3 }, { kind: "at", at: "2027-02-08T20:00:00.000Z" }] })] });
  expect(scheduleForDay(s, S, "2027-02-07").some((n) => n.kind === "perso" && n.fireAt === "2027-02-07T11:00:00.000Z")).toBe(true);
  expect(scheduleForDay(s, S, "2027-02-08").some((n) => n.kind === "perso" && n.fireAt === "2027-02-08T20:00:00.000Z")).toBe(true);
});

describe("dueNow", () => {
  const s = snap({ appointments: [appt()] });
  test("renvoie le résumé du matin peu après 07:00", () => {
    expect(dueNow(s, S, "2027-02-10T11:05:00.000Z", new Set()).map((n) => n.kind)).toContain("digest_matin");
  });
  test("ne renvoie pas une notification déjà envoyée", () => {
    const key = dueNow(s, S, "2027-02-10T11:05:00.000Z", new Set()).find((n) => n.kind === "digest_matin")!.key;
    expect(dueNow(s, S, "2027-02-10T11:05:00.000Z", new Set([key])).some((n) => n.key === key)).toBe(false);
  });
  test("une notification de plus de 12 h n'est plus envoyée", () => {
    expect(dueNow(s, S, "2027-02-10T23:30:00.000Z", new Set()).some((n) => n.kind === "digest_matin")).toBe(false);
  });
  test("un passage manqué délivre quand même le rappel en retard (< 12 h)", () => {
    expect(dueNow(s, S, "2027-02-10T03:00:00.000Z", new Set()).some((n) => n.kind === "veille")).toBe(true);
  });
});

test("J-7 pour une tâche importante à échéance (ex. « envoyer avant le 15/01 »)", () => {
  const t = task({ id: "t9", title: "Envoyer le dossier", important: true, dueDate: "2027-01-15" });
  const n = scheduleForDay(snap({ tasks: [t] }), DEFAULT_SETTINGS, "2027-01-08");
  expect(n.map((x) => x.key)).toContain("j7:task:t9:2027-01-15");
  expect(n.find((x) => x.kind === "j_moins_7")?.fireAt).toBe("2027-01-08T11:00:00.000Z");
});

test("pas de J-7 pour une tâche déjà faite ou non importante", () => {
  const n = scheduleForDay(snap({ tasks: [
    task({ id: "a", important: true, dueDate: "2027-01-15", status: "fait" }),
    task({ id: "b", important: false, dueDate: "2027-01-15" }),
  ] }), DEFAULT_SETTINGS, "2027-01-08");
  expect(n.filter((x) => x.kind === "j_moins_7")).toEqual([]);
});

test("rappel personnalisé J-90 (accepté par le formulaire) : bien envoyé", () => {
  const a = appt({ id: "a90", customReminders: [{ kind: "offset_days", days: 90 }] });
  const n = scheduleForDay(snap({ appointments: [a] }), DEFAULT_SETTINGS, "2026-11-12");
  expect(n.filter((x) => x.kind === "perso")).toHaveLength(1);
});
