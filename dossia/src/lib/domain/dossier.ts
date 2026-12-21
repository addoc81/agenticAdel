import type { Dossier, DossierStage, Piece } from "./types";

export const STAGES: DossierStage[] = ["preparation", "depot", "attente", "complement", "decision", "cloture"];

export const STAGE_LABELS: Record<DossierStage, string> = {
  preparation: "Préparation", depot: "Dépôt", attente: "Attente",
  complement: "Demande de complément", decision: "Décision", cloture: "Clôture",
};

const DONE = new Set(["recu", "envoye", "accepte"]);

/** Progression 0..100 : moitié étape, moitié pièces (étape seule s'il n'y a aucune pièce). */
export function dossierProgress(d: Dossier, pieces: Piece[]): number {
  const stageRatio = STAGES.indexOf(d.stage) / (STAGES.length - 1);
  const own = pieces.filter((p) => p.dossierId === d.id);
  if (own.length === 0) return Math.round(stageRatio * 100);
  const pieceRatio = own.filter((p) => DONE.has(p.status)).length / own.length;
  return Math.round(stageRatio * 50 + pieceRatio * 50);
}

export type HistoryKind = "creation" | "etape" | "piece" | "document" | "relance";

export function historyEntry(kind: HistoryKind, detail: string, atUtc: string) {
  return { kind, detail, at: atUtc };
}
