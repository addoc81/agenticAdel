import type { Extraction } from "./schema";

type Src = "document" | "suggestion";

export interface Drafts {
  appointment: {
    title: string;
    date: string | null;
    time: string | null;
    location: string | null;
    notes: string;
    fromDocument: Record<string, string>; // champ -> citation exacte
  } | null;
  pieces: { label: string; source: Src; quote: string | null; checked: boolean }[];
  tasks: { title: string; dueDate: string | null; source: Src; checked: boolean }[];
  needsManualDate: boolean;
  warnings: string[];
}

/** Un élément n'est « du document » que s'il a une citation non vide. */
const realSource = (source: Src, quote: string | null): Src => (source === "document" && quote && quote.trim() ? "document" : "suggestion");

export function toDrafts(e: Extraction): Drafts {
  let appointment: Drafts["appointment"] = null;
  if (e.appointment) {
    const a = e.appointment;
    const fromDocument: Record<string, string> = {};
    for (const [k, f] of Object.entries(a)) {
      if (f.value !== null && realSource(f.source, f.quote) === "document") fromDocument[k] = f.quote!;
    }
    const notes = [
      a.service.value && `Service : ${a.service.value}`,
      a.reference.value && `Référence : ${a.reference.value}`,
      e.summary,
    ].filter(Boolean).join("\n");
    appointment = {
      title: a.title.value ?? "Rendez-vous",
      date: a.date.value,
      time: a.time.value,
      location: a.location.value,
      notes,
      fromDocument,
    };
  }

  const pieces = e.pieces.map((p) => {
    const source = realSource(p.source, p.quote);
    return { label: p.label, source, quote: source === "document" ? p.quote : null, checked: source === "document" };
  });

  const tasks = e.deadlines.map((d) => {
    const source = realSource(d.source, d.quote);
    return { title: d.label, dueDate: d.date, source, checked: source === "document" };
  });

  return {
    appointment,
    pieces,
    tasks,
    needsManualDate: appointment !== null && appointment.date === null,
    warnings: e.warnings,
  };
}
