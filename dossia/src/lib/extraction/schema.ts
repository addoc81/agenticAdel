import { z } from "zod";

const source = z.enum(["document", "suggestion"]);
const sourced = () => z.object({ value: z.string().nullable(), source, quote: z.string().nullable() });

export const ExtractionSchema = z.object({
  documentType: z.enum(["convocation", "courrier", "formulaire", "facture", "attestation", "autre"]),
  summary: z.string(),
  appointment: z
    .object({
      title: sourced(),
      date: sourced(), // YYYY-MM-DD
      time: sourced(), // HH:mm
      location: sourced(),
      service: sourced(),
      reference: sourced(),
    })
    .nullable(),
  deadlines: z.array(z.object({ label: z.string(), date: z.string().nullable(), source, quote: z.string().nullable() })),
  pieces: z.array(z.object({ label: z.string(), source, quote: z.string().nullable() })),
  contacts: z.array(z.object({ label: z.string(), value: z.string(), quote: z.string() })),
  warnings: z.array(z.string()),
});

export type Extraction = z.infer<typeof ExtractionSchema>;
