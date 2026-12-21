import { atLocal, allDayInstant, isCalendarDate, isClockTime } from "./time";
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
    if (!isCalendarDate(c.appointment.date)) return { ok: false, error: "Date du rendez-vous invalide : choisissez-la dans le calendrier." };
    if (c.appointment.time && !isClockTime(c.appointment.time)) return { ok: false, error: "Heure du rendez-vous invalide : choisissez-la dans la liste." };
    appointment = {
      title: c.appointment.title.trim() || "Rendez-vous",
      starts_at: c.appointment.time ? atLocal(c.appointment.date, c.appointment.time, tz) : allDayInstant(c.appointment.date),
      all_day: !c.appointment.time,
      location: c.appointment.location,
      notes: c.appointment.notes,
      important: c.appointment.important,
    };
  }

  const badTask = c.tasks.find((t) => t.dueDate && !isCalendarDate(t.dueDate));
  if (badTask) return { ok: false, error: `Date d’échéance invalide pour « ${badTask.title} ».` };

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
