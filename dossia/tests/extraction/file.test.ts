import { expect, test } from "vitest";
import { FILE_ERRORS, MAX_FILE_BYTES, validateFile } from "@/lib/extraction/file";

const bytes = (...b: (number | string)[]) =>
  new Uint8Array(b.flatMap((x) => (typeof x === "string" ? [...Buffer.from(x)] : [x])));
const f = (head: Uint8Array, over: Partial<{ name: string; type: string; size: number; tail: Uint8Array }> = {}) => ({
  name: "doc", type: "", size: 1000, head, tail: new Uint8Array(), ...over,
});

const PDF = bytes("%PDF-1.7\n");
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const JPG = bytes(0xff, 0xd8, 0xff, 0xe0);
const WEBP = bytes("RIFF", 0, 0, 0, 0, "WEBP");
const HEIC = bytes(0, 0, 0, 0x18, "ftypheic");

test("photo HEIC refusée avec un message clair", () => {
  expect(validateFile(f(HEIC, { name: "IMG_001.heic" }))).toEqual({ ok: false, error: "Format non pris en charge. Utilisez un PDF ou une photo JPEG/PNG." });
});

test("PDF de 25 Mo refusé", () => {
  expect(validateFile(f(PDF, { size: 25 * 1024 * 1024 }))).toEqual({ ok: false, error: FILE_ERRORS.size });
  expect(FILE_ERRORS.size).toContain("4 Mo");
  expect(MAX_FILE_BYTES).toBe(4 * 1024 * 1024);
});

test("PDF protégé par mot de passe refusé (dans l'en-tête ou la fin du fichier)", () => {
  const err = { ok: false, error: "Ce PDF est protégé par un mot de passe. Enregistrez-le sans protection puis réessayez." };
  expect(validateFile(f(bytes("%PDF-1.7\n1 0 obj << /Encrypt 5 0 R >>")))).toEqual(err);
  expect(validateFile(f(PDF, { tail: bytes("trailer << /Root 1 0 R /Encrypt 9 0 R >>") }))).toEqual(err);
});

test("le contenu prime sur l'extension : .pdf contenant un PNG → image/png", () => {
  expect(validateFile(f(PNG, { name: "scan.pdf", type: "application/pdf" }))).toEqual({ ok: true, mimeType: "image/png" });
});

test("JPEG, WebP et PDF valides acceptés", () => {
  expect(validateFile(f(JPG))).toEqual({ ok: true, mimeType: "image/jpeg" });
  expect(validateFile(f(WEBP))).toEqual({ ok: true, mimeType: "image/webp" });
  expect(validateFile(f(PDF))).toEqual({ ok: true, mimeType: "application/pdf" });
});

test("fichier vide refusé", () => {
  expect(validateFile(f(new Uint8Array(), { size: 0 })).ok).toBe(false);
});

test("au-delà de 4 Mo, refusé côté serveur aussi", () => {
  expect(validateFile({ name: "a.pdf", type: "application/pdf", size: 4.5 * 1024 * 1024, head: Buffer.from("%PDF-1.7"), tail: new Uint8Array() }))
    .toEqual({ ok: false, error: FILE_ERRORS.size });
});
