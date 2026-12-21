import { expect, test } from "vitest";
import { UPLOAD_LIMIT_BYTES, errorFromResponse, uploadPlan } from "@/lib/extraction/upload";

const MB = 1024 * 1024;

test("limite d'envoi sous le plafond de l'hébergeur (4,5 Mo) et de l'IA pour les images (5 Mo)", () => {
  expect(UPLOAD_LIMIT_BYTES).toBeLessThanOrEqual(4 * MB);
});

test("petit fichier : envoyé tel quel", () => {
  expect(uploadPlan({ type: "application/pdf", size: 2 * MB })).toEqual({ action: "send" });
});

test("grosse photo : réduite sur le téléphone avant l'envoi", () => {
  expect(uploadPlan({ type: "image/jpeg", size: 9 * MB })).toEqual({ action: "compress" });
  expect(uploadPlan({ type: "image/png", size: 6 * MB })).toEqual({ action: "compress" });
});

test("gros PDF : message clair avant tout envoi", () => {
  const p = uploadPlan({ type: "application/pdf", size: 8 * MB });
  expect(p).toMatchObject({ action: "error" });
  expect(p.action === "error" && p.message).toContain("4 Mo");
});

test("réponse 413 de l'hébergeur (non JSON) : message de taille, pas « pas de connexion »", () => {
  expect(errorFromResponse(413, "Request Entity Too Large")).toContain("4 Mo");
  expect(errorFromResponse(400, JSON.stringify({ error: "Format non pris en charge." }))).toBe("Format non pris en charge.");
  expect(errorFromResponse(502, "<html>")).toBe("L’analyse a échoué. Réessayez dans un instant.");
});
