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

const withAppt = (date: { value: string | null; source: "document" | "suggestion"; quote: string | null }, time = sample().appointment!.time) =>
  toDrafts(sample({ appointment: { ...sample().appointment!, date, time } }));

test("date mal formée (« 03/04 ») : effacée, saisie manuelle exigée", () => {
  const d = withAppt({ value: "03/04", source: "document", quote: "le 03/04" });
  expect(d.appointment!.date).toBeNull();
  expect(d.needsManualDate).toBe(true);
});

test("année absente du document : l'IA ne peut pas la compléter", () => {
  const d = withAppt({ value: "2027-04-03", source: "document", quote: "le 03/04 à 9h" });
  expect(d.appointment!.date).toBeNull();
  expect(d.needsManualDate).toBe(true);
});

test("date seulement suggérée par l'IA : jamais pré-remplie", () => {
  const d = withAppt({ value: "2027-04-03", source: "suggestion", quote: null });
  expect(d.appointment!.date).toBeNull();
  expect(d.needsManualDate).toBe(true);
});

test("date impossible (31 février) : effacée", () => {
  expect(withAppt({ value: "2027-02-31", source: "document", quote: "31/02/2027" }).appointment!.date).toBeNull();
});

test("année écrite sur deux chiffres dans le document : acceptée", () => {
  expect(withAppt({ value: "2027-04-03", source: "document", quote: "le 03/04/27" }).appointment!.date).toBe("2027-04-03");
});

test("heure mal formée (« 9h30 ») : effacée", () => {
  const d = withAppt(sample().appointment!.date, { value: "9h30", source: "document", quote: "à 9h30" });
  expect(d.appointment!.time).toBeNull();
});

test("échéance à date mal formée ou sans année dans le document : pas de date", () => {
  const d = toDrafts(sample({ deadlines: [
    { label: "A", date: "15/01", source: "document", quote: "avant le 15/01" },
    { label: "B", date: "2027-01-15", source: "document", quote: "avant le 15 janvier" },
  ] }));
  expect(d.tasks.map((t) => t.dueDate)).toEqual([null, null]);
});
