import { expect, test } from "vitest";
import { extractDocument, type ParseClient } from "@/lib/extraction/extract";
import { sample } from "./sample";

const PDF = { bytes: Buffer.from("%PDF-1.7 test"), mimeType: "application/pdf" as const };
const JPG = { bytes: Buffer.from([0xff, 0xd8, 0xff, 0x00]), mimeType: "image/jpeg" as const };

function fake(result: unknown, seen: unknown[] = []): ParseClient {
  return { beta: { messages: { parse: async (p: unknown) => { seen.push(p); if (result instanceof Error) throw result; return result as never; } } } };
}

test("refus du modèle : message d'erreur en français, rien n'est extrait", async () => {
  const r = await extractDocument(PDF, "2027-01-15", fake({ stop_reason: "refusal", parsed_output: null }));
  expect(r).toEqual({ ok: false, error: "Le document n'a pas pu être analysé. Saisissez les informations manuellement." });
});

test("réponse illisible : même message", async () => {
  const r = await extractDocument(PDF, "2027-01-15", fake({ stop_reason: "end_turn", parsed_output: null }));
  expect(r.ok).toBe(false);
});

test("erreur réseau ou API : même message, pas d'exception", async () => {
  const r = await extractDocument(PDF, "2027-01-15", fake(new Error("boom")));
  expect(r.ok).toBe(false);
});

test("réponse valide : extraction renvoyée", async () => {
  const r = await extractDocument(PDF, "2027-01-15", fake({ stop_reason: "end_turn", parsed_output: sample() }));
  expect(r).toEqual({ ok: true, extraction: sample() });
});

test("un PDF est envoyé comme document, avec le bon modèle et la date du jour", async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- inspection libre de la requête envoyée
  const seen: any[] = [];
  await extractDocument(PDF, "2027-01-15", fake({ stop_reason: "end_turn", parsed_output: sample() }, seen));
  const p = seen[0];
  expect(p.model).toBe("claude-opus-5-5");
  expect(p.output_config.effort).toBe("low");
  const blocks = p.messages[0].content;
  expect(blocks[0]).toMatchObject({ type: "document", source: { type: "base64", media_type: "application/pdf" } });
  expect(blocks[1].text).toContain("2027-01-15");
});

test("une photo est envoyée comme image", async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- inspection libre de la requête envoyée
  const seen: any[] = [];
  await extractDocument(JPG, "2027-01-15", fake({ stop_reason: "end_turn", parsed_output: sample() }, seen));
  expect(seen[0].messages[0].content[0]).toMatchObject({ type: "image", source: { type: "base64", media_type: "image/jpeg" } });
});
