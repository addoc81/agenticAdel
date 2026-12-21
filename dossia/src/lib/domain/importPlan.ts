import { atLocal } from "./time";
import type { DossierType } from "./types";

/** Ce que la personne a validé sur l'écran d'import (seuls les éléments cochés sont transmis). */
export interface ConfirmedImport {
  appointment: { title: string; date: string | null; time: string | null; location: string | null; notes: string; important: boolean } | null;
  dossier: { mode: "none" } | { mode: "existing"; id: string } | { mode: "new"; title: string; type: DossierType };
  pieces: { label: string; source: "document" | "suggestion"; quote: string | null }[];
  tasks: { title: string; dueDate: string | null; source: "document" | "suggestion" }[];
}

export type ImportPlan =
  | {
      ok: true;
      appointment: { title: string; starts_at: string; all_day: boolean; location: string | null; notes: string; important: boolean } | null;
      newDossier: { title: string; type: DossierType } | null;
      dossierId: string | null;
      pieces: { label: string; source: "document" | "suggestion"; quote: string | null; status: "a_obtenir" }[];
      tasks: { title: string; due_date: string | null; important: boolean; priority: 1 }[];
    }
  | { ok: false; error: string };

export function planImport(c: ConfirmedImport, tz: string): ImportPlan {
  let appointment = null;
  if (c.appointment) {
    if (!c.appointment.date) return { ok: false, error: "Indiquez la date du rendez-vous avant de confirmer." };
    appointment = {
      title: c.appointment.title.trim() || "Rendez-vous",
      starts_at: atLocal(c.appointment.date, c.appointment.time ?? "00:00", tz),
      all_day: !c.appointment.time,
      location: c.appointment.location,
      notes: c.appointment.notes,
      important: c.appointment.important,
    };
  }

  let newDossier: { title: string; type: DossierType } | null = null;
  let dossierId: string | null = null;
  if (c.dossier.mode === "existing") dossierId = c.dossier.id;
  else if (c.dossier.mode === "new") newDossier = { title: c.dossier.title, type: c.dossier.type };
  else if (c.pieces.length) newDossier = { title: appointment?.title ?? "Nouveau dossier", type: "autre" };

  return {
    ok: true,
    appointment,
    newDossier,
    dossierId,
    pieces: c.pieces.map((p) => ({ label: p.label, source: p.source, quote: p.source === "document" ? p.quote : null, status: "a_obtenir" as const })),
    tasks: c.tasks.map((t) => ({ title: t.title, due_date: t.dueDate, important: true, priority: 1 as const })),
  };
}
