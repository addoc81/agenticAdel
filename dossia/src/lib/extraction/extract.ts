import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ExtractionSchema, type Extraction } from "./schema";
import { EXTRACTION_SYSTEM_PROMPT } from "./prompt";

export type SupportedMime = "application/pdf" | "image/jpeg" | "image/png" | "image/webp";

/** Sous-ensemble du client Anthropic utilisé ici (permet de le remplacer dans les tests). */
export interface ParseClient {
  beta: { messages: { parse: (params: never) => Promise<{ stop_reason: string | null; parsed_output: Extraction | null }> } };
}

export const EXTRACTION_ERROR = "Le document n'a pas pu être analysé. Saisissez les informations manuellement.";
export const EXTRACTION_MODEL = "claude-opus-5-5";

export async function extractDocument(
  file: { bytes: Buffer; mimeType: SupportedMime },
  todayLocal: string,
  client?: ParseClient,
): Promise<{ ok: true; extraction: Extraction } | { ok: false; error: string }> {
  const data = file.bytes.toString("base64");
  const fileBlock =
    file.mimeType === "application/pdf"
      ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data } }
      : { type: "image" as const, source: { type: "base64" as const, media_type: file.mimeType, data } };

  const params = {
    model: EXTRACTION_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default" as const,
    output_config: { effort: "low" as const, format: betaZodOutputFormat(ExtractionSchema) },
    system: EXTRACTION_SYSTEM_PROMPT,
    messages: [
      {
        role: "user" as const,
        content: [fileBlock, { type: "text" as const, text: `Date du jour : ${todayLocal}. Analyse ce document.` }],
      },
    ],
  };

  try {
    const c = client ?? (new Anthropic() as unknown as ParseClient);
    const res = await c.beta.messages.parse(params as never);
    if (res.stop_reason === "refusal" || !res.parsed_output) return { ok: false, error: EXTRACTION_ERROR };
    return { ok: true, extraction: res.parsed_output };
  } catch (err) {
    console.error("Extraction échouée", err instanceof Anthropic.APIError ? `${err.status} ${err.message}` : err);
    return { ok: false, error: EXTRACTION_ERROR };
  }
}
