import type { Extraction } from "./schema";
import { isCalendarDate, isClockTime } from "@/lib/domain/time";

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

/**
 * Une date n'est reprise que si elle est valide, issue du document, et si son année figure dans la citation
 * (« 2027 », ou « /27 » en fin de date) : l'IA ne doit jamais compléter une année absente.
 */
function documentDate(value: string | null, source: Src, quote: string | null): string | null {
  if (!isCalendarDate(value) || realSource(source, quote) !== "document") return null;
  const year = value.slice(0, 4);
  const shortYear = new RegExp(`\\d{1,2}\\s*[/.-]\\s*\\d{1,2}\\s*[/.-]\\s*${year.slice(2)}(?!\\d)`);
  return quote!.includes(year) || shortYear.test(quote!) ? value : null;
}

export function toDrafts(e: Extraction): Drafts {
  let appointment: Drafts["appointment"] = null;
  if (e.appointment) {
    const a = e.appointment;
    const fromDocument: Record<string, string> = {};
    for (const [k, f] of Object.entries(a)) {
      if (f.value !== null && realSource(f.source, f.quote) === "document") fromDocument[k] = f.quote!;
    }
    const date = documentDate(a.date.value, a.date.source, a.date.quote);
    if (!date) delete fromDocument.date;
    const notes = [
      a.service.value && `Service : ${a.service.value}`,
      a.reference.value && `Référence : ${a.reference.value}`,
      e.summary,
    ].filter(Boolean).join("\n");
    appointment = {
      title: a.title.value ?? "Rendez-vous",
      date,
      time: isClockTime(a.time.value) && realSource(a.time.source, a.time.quote) === "document" ? a.time.value : null,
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
    return { title: d.label, dueDate: documentDate(d.date, d.source, d.quote), source, checked: source === "document" };
  });

  return {
    appointment,
    pieces,
    tasks,
    needsManualDate: appointment !== null && appointment.date === null,
    warnings: e.warnings,
  };
}
