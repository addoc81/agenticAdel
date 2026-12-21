import { expect, test } from "vitest";
import { planImport, type ConfirmedImport } from "@/lib/domain/importPlan";

const TZ = "America/Martinique";
const base: ConfirmedImport = {
  appointment: { title: "Préfecture", date: "2027-02-10", time: "09:30", location: "FDF", notes: "Réf. 1", important: true },
  dossier: { mode: "none" },
  pieces: [{ label: "Passeport", source: "document", quote: "votre passeport" }],
  tasks: [{ title: "Envoyer le justificatif", dueDate: "2027-02-01", source: "document" }],
};

test("rendez-vous à l'heure locale, en UTC", () => {
  const p = planImport(base, TZ);
  expect(p.ok && p.appointment).toMatchObject({ title: "Préfecture", starts_at: "2027-02-10T13:30:00.000Z", all_day: false, important: true });
});

test("sans heure : rendez-vous sur la journée entière", () => {
  const p = planImport({ ...base, appointment: { ...base.appointment!, time: null } }, TZ);
  expect(p.ok && p.appointment).toMatchObject({ starts_at: "2027-02-10T12:00:00.000Z", all_day: true });
});

test("rendez-vous sans date : refus avec message", () => {
  expect(planImport({ ...base, appointment: { ...base.appointment!, date: null } }, TZ))
    .toEqual({ ok: false, error: "Indiquez la date du rendez-vous avant de confirmer." });
});

test("des pièces sans dossier choisi : un dossier est créé au nom du rendez-vous", () => {
  const p = planImport(base, TZ);
  expect(p.ok && p.newDossier).toEqual({ title: "Préfecture", type: "autre" });
});

test("rien à créer pour un dossier si aucune pièce et aucun dossier demandé", () => {
  const p = planImport({ ...base, pieces: [] }, TZ);
  expect(p.ok && p.newDossier).toBeNull();
});

test("dossier existant : pas de nouveau dossier, les pièces y sont rattachées", () => {
  const p = planImport({ ...base, dossier: { mode: "existing", id: "d9" } }, TZ);
  expect(p.ok && p.newDossier).toBeNull();
  expect(p.ok && p.dossierId).toBe("d9");
  expect(p.ok && p.pieces[0]).toEqual({ label: "Passeport", source: "document", quote: "votre passeport", status: "a_obtenir" });
});

test("une suggestion garde sa nature (jamais présentée comme exigée par le document)", () => {
  const p = planImport({ ...base, pieces: [{ label: "Photos", source: "suggestion", quote: "inventé" }] }, TZ);
  expect(p.ok && p.pieces[0]).toMatchObject({ source: "suggestion", quote: null });
});

test("les échéances deviennent des tâches importantes", () => {
  const p = planImport(base, TZ);
  expect(p.ok && p.tasks).toEqual([{ title: "Envoyer le justificatif", due_date: "2027-02-01", important: true, priority: 1 }]);
});

test("document sans rendez-vous ni pièce : seulement les tâches", () => {
  const p = planImport({ ...base, appointment: null, pieces: [] }, TZ);
  expect(p.ok && p.appointment).toBeNull();
  expect(p.ok && p.tasks).toHaveLength(1);
});

test("date ou heure invalides envoyées au serveur : message clair, pas de plantage", () => {
  expect(planImport({ ...base, appointment: { ...base.appointment!, date: "03/04" } }, TZ))
    .toEqual({ ok: false, error: "Date du rendez-vous invalide : choisissez-la dans le calendrier." });
  expect(planImport({ ...base, appointment: { ...base.appointment!, time: "9h30" } }, TZ))
    .toEqual({ ok: false, error: "Heure du rendez-vous invalide : choisissez-la dans la liste." });
  expect(planImport({ ...base, tasks: [{ ...base.tasks[0], dueDate: "15/01" }] }, TZ))
    .toEqual({ ok: false, error: "Date d’échéance invalide pour « Envoyer le justificatif »." });
});
