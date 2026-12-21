import { describe, expect, test } from "vitest";
import { buildDashboard, search } from "@/lib/domain/dashboard";
import { appt, dossier, piece, snap, task } from "./fixtures";

const TZ = "America/Martinique";
const TODAY = "2027-02-10";

describe("Aujourd'hui / À venir", () => {
  test("un RDV à 23:30 locale (03:30 UTC le lendemain) est bien aujourd'hui", () => {
    const d = buildDashboard(snap({ appointments: [appt({ startsAt: "2027-02-11T03:30:00.000Z" })] }), TODAY, TZ, 7);
    expect(d.today.appointments).toHaveLength(1);
    expect(d.upcoming.appointments).toHaveLength(0);
  });
  test("horizon 7 jours exclut J+8, 30 jours l'inclut", () => {
    const s = snap({ appointments: [appt({ startsAt: "2027-02-18T13:00:00.000Z" })] });
    expect(buildDashboard(s, TODAY, TZ, 7).upcoming.appointments).toHaveLength(0);
    expect(buildDashboard(s, TODAY, TZ, 30).upcoming.appointments).toHaveLength(1);
  });
  test("tâches du jour et à venir, tâches faites exclues", () => {
    const s = snap({ tasks: [task({ id: "t1", dueDate: TODAY }), task({ id: "t2", dueDate: "2027-02-12" }), task({ id: "t3", dueDate: TODAY, status: "fait" })] });
    const d = buildDashboard(s, TODAY, TZ, 7);
    expect(d.today.tasks.map((t) => t.id)).toEqual(["t1"]);
    expect(d.upcoming.tasks.map((t) => t.id)).toEqual(["t2"]);
  });
});

describe("À traiter", () => {
  test("tâches en retard, pièces manquantes, dossier en demande de complément", () => {
    const s = snap({
      tasks: [task({ dueDate: "2027-02-01" })],
      dossiers: [dossier({ stage: "complement" }), dossier({ id: "d2", stage: "cloture" })],
      pieces: [piece(), piece({ id: "p2", status: "accepte" })],
    });
    const d = buildDashboard(s, TODAY, TZ, 7);
    expect(d.toHandle.overdueTasks).toHaveLength(1);
    expect(d.toHandle.missingPieces.map((p) => p.id)).toEqual(["p1"]);
    expect(d.toHandle.dossiersNeedingAction.map((x) => x.id)).toEqual(["d1"]);
  });
  test("un dossier clôturé n'est pas actif", () => {
    const d = buildDashboard(snap({ dossiers: [dossier({ stage: "cloture" })] }), TODAY, TZ, 7);
    expect(d.activeDossiers).toEqual([]);
  });
});

test("recherche insensible aux accents et à la casse", () => {
  const r = search(snap({ appointments: [appt({ title: "Préfecture" })], pieces: [piece({ label: "Acte de naissance" })] }), "prefecture");
  expect(r).toEqual([{ type: "appointment", id: "a1", title: "Préfecture" }]);
  expect(search(snap({ pieces: [piece({ label: "Acte de naissance" })] }), "NAISSANCE")[0].type).toBe("piece");
  expect(search(snap({ appointments: [appt()] }), "  ")).toEqual([]);
});
