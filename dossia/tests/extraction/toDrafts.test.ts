import { expect, test } from "vitest";
import { toDrafts } from "@/lib/extraction/toDrafts";
import { sample } from "./sample";

test("date absente du document : saisie manuelle exigée, aucune date inventée", () => {
  const e = sample();
  e.appointment!.date = { value: null, source: "document", quote: null };
  const d = toDrafts(e);
  expect(d.needsManualDate).toBe(true);
  expect(d.appointment?.date).toBeNull();
});

test("une pièce « du document » sans citation est rétrogradée en suggestion non cochée", () => {
  const d = toDrafts(sample({ pieces: [{ label: "Passeport", source: "document", quote: "" }] }));
  expect(d.pieces[0]).toMatchObject({ label: "Passeport", source: "suggestion", checked: false });
});

test("pièces : document cochée, suggestion non cochée", () => {
  const d = toDrafts(sample());
  expect(d.pieces).toEqual([
    { label: "Passeport", source: "document", quote: "votre passeport en cours de validité", checked: true },
    { label: "Photos d'identité", source: "suggestion", quote: null, checked: false },
  ]);
});

test("une échéance devient une tâche à la même date", () => {
  const d = toDrafts(sample());
  expect(d.tasks).toEqual([{ title: "Envoyer le justificatif de domicile", dueDate: "2027-02-01", source: "document", checked: true }]);
});

test("le rendez-vous reprend date, heure, lieu, et note les citations", () => {
  const d = toDrafts(sample());
  expect(d.appointment).toMatchObject({ title: "Renouvellement titre de séjour", date: "2027-02-10", time: "09:30", location: "Préfecture de Fort-de-France" });
  expect(d.appointment?.fromDocument.date).toBe("le 10 février 2027");
  expect(d.appointment?.fromDocument.title).toBeUndefined();
  expect(d.appointment?.notes).toContain("REF-123");
  expect(d.needsManualDate).toBe(false);
});

test("pas de rendez-vous dans le document : pas de brouillon de rendez-vous", () => {
  const d = toDrafts(sample({ appointment: null }));
  expect(d.appointment).toBeNull();
  expect(d.needsManualDate).toBe(false);
});

test("un champ « document » sans citation est traité comme suggestion (pas dans fromDocument)", () => {
  const e = sample();
  e.appointment!.location = { value: "Mairie", source: "document", quote: null };
  expect(toDrafts(e).appointment?.fromDocument.location).toBeUndefined();
});
