import { expect, test } from "vitest";
import { dossierProgress, historyEntry, STAGES } from "@/lib/domain/dossier";
import { dossier, piece } from "./fixtures";

test("6 étapes dans l'ordre", () => {
  expect(STAGES).toEqual(["preparation", "depot", "attente", "complement", "decision", "cloture"]);
});
test("clôturé avec toutes les pièces acceptées : 100 %", () => {
  expect(dossierProgress(dossier({ stage: "cloture" }), [piece({ status: "accepte" })])).toBe(100);
});
test("en préparation sans pièce : 0 %", () => {
  expect(dossierProgress(dossier(), [])).toBe(0);
});
test("en attente (index 2/5) avec 1 pièce reçue sur 2 : 20 + 25 = 45 %", () => {
  expect(dossierProgress(dossier({ stage: "attente" }), [piece({ status: "recu" }), piece({ id: "p2" })])).toBe(45);
});
test("ne compte que les pièces du dossier", () => {
  expect(dossierProgress(dossier(), [piece({ dossierId: "autre", status: "accepte" })])).toBe(0);
});
test("entrée d'historique", () => {
  expect(historyEntry("etape", "Dépôt effectué", "2027-02-10T12:00:00.000Z")).toEqual({ kind: "etape", detail: "Dépôt effectué", at: "2027-02-10T12:00:00.000Z" });
});
test("sans pièce, la progression suit uniquement l'étape", () => {
  expect(dossierProgress(dossier({ stage: "cloture" }), [])).toBe(100);
  expect(dossierProgress(dossier({ stage: "attente" }), [])).toBe(40);
});
