import type { Extraction } from "@/lib/extraction/schema";

export const sample = (over: Partial<Extraction> = {}): Extraction => ({
  documentType: "convocation",
  summary: "Convocation à la préfecture pour le renouvellement du titre de séjour.",
  appointment: {
    title: { value: "Renouvellement titre de séjour", source: "suggestion", quote: null },
    date: { value: "2027-02-10", source: "document", quote: "le 10 février 2027" },
    time: { value: "09:30", source: "document", quote: "à 9h30" },
    location: { value: "Préfecture de Fort-de-France", source: "document", quote: "Préfecture de Fort-de-France" },
    service: { value: "Service des étrangers", source: "document", quote: "Service des étrangers" },
    reference: { value: "REF-123", source: "document", quote: "Réf. REF-123" },
  },
  deadlines: [{ label: "Envoyer le justificatif de domicile", date: "2027-02-01", source: "document", quote: "avant le 1er février 2027" }],
  pieces: [
    { label: "Passeport", source: "document", quote: "votre passeport en cours de validité" },
    { label: "Photos d'identité", source: "suggestion", quote: null },
  ],
  contacts: [],
  warnings: [],
  ...over,
});
