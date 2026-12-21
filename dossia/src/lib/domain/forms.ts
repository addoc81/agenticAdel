import { atLocal, allDayInstant } from "./time";
import type { CustomReminder, Recurrence } from "./types";

type Form = { get(name: string): FormDataEntryValue | null };
type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const str = (f: Form, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const bool = (f: Form, k: string) => f.get(k) === "on" || f.get(k) === "true";
const space = (f: Form) => (str(f, "space") === "pro" ? "pro" : "perso");
const isDate = (v: string | null) => v !== null && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isTime = (v: string | null) => v !== null && /^\d{2}:\d{2}$/.test(v);

function reminders(f: Form, tz: string): CustomReminder[] {
  const out: CustomReminder[] = [];
  for (const part of (str(f, "reminder_days") ?? "").split(/[,;\s]+/)) {
    const n = Number(part.replace(/^J-?/i, ""));
    if (part && Number.isInteger(n) && n > 0 && n <= 365) out.push({ kind: "offset_days", days: n });
  }
  const at = str(f, "reminder_at"); // "YYYY-MM-DDTHH:mm" heure locale
  if (at && isDate(at.slice(0, 10)) && isTime(at.slice(11, 16))) out.push({ kind: "at", at: atLocal(at.slice(0, 10), at.slice(11, 16), tz) });
  return out;
}

export function parseAppointmentForm(f: Form, tz: string): Result<{
  title: string; starts_at: string; all_day: boolean; location: string | null; contact: string | null; notes: string | null;
  space: "perso" | "pro"; important: boolean; recurrence: Recurrence; dossier_id: string | null; custom_reminders: CustomReminder[];
}> {
  const title = str(f, "title");
  if (!title) return { ok: false, error: "Le titre est obligatoire." };
  const date = str(f, "date");
  if (!isDate(date)) return { ok: false, error: "La date est obligatoire." };
  const time = str(f, "time");
  const freq = str(f, "recurrence");
  const recurrence: Recurrence =
    freq === "daily" || freq === "weekly" || freq === "monthly" || freq === "yearly"
      ? { freq, interval: Math.max(1, Number(str(f, "interval") ?? 1) || 1), until: isDate(str(f, "until")) ? str(f, "until") : null }
      : null;
  return {
    ok: true,
    value: {
      title, starts_at: isTime(time) ? atLocal(date!, time!, tz) : allDayInstant(date!), all_day: !isTime(time),
      location: str(f, "location"), contact: str(f, "contact"), notes: str(f, "notes"), space: space(f),
      important: bool(f, "important"), recurrence, dossier_id: str(f, "dossier_id"), custom_reminders: reminders(f, tz),
    },
  };
}

export function parseTaskForm(f: Form): Result<{
  title: string; due_date: string | null; priority: 1 | 2 | 3; important: boolean; category: string | null; status: "a_faire" | "en_cours" | "fait";
  space: "perso" | "pro"; appointment_id: string | null; dossier_id: string | null;
}> {
  const title = str(f, "title");
  if (!title) return { ok: false, error: "Le titre est obligatoire." };
  const p = Math.min(3, Math.max(1, Number(str(f, "priority") ?? 2) || 2)) as 1 | 2 | 3;
  const st = str(f, "status");
  return {
    ok: true,
    value: {
      title, due_date: isDate(str(f, "due_date")) ? str(f, "due_date") : null, priority: p, important: bool(f, "important"),
      category: str(f, "category"), status: st === "en_cours" || st === "fait" ? st : "a_faire", space: space(f),
      appointment_id: str(f, "appointment_id"), dossier_id: str(f, "dossier_id"),
    },
  };
}
