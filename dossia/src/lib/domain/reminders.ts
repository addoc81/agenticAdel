import type { Appointment, CustomReminder, Dossier, Piece, Settings, Task } from "./types";
import { addDays, atLocal, localDate, localTime } from "./time";
import { occurrencesBetween } from "./recurrence";

export interface Snapshot {
  appointments: Appointment[];
  tasks: Task[];
  dossiers: Dossier[];
  pieces: Piece[];
}

export type NotificationKind = "digest_matin" | "veille" | "j_moins_7" | "relance_dossier" | "perso";

export interface ScheduledNotification {
  key: string;
  kind: NotificationKind;
  fireAt: string; // ISO UTC
  refType: "appointment" | "task" | "dossier" | "digest";
  refId: string;
  appointment?: { title: string; startsAt: string; location: string | null; allDay?: boolean };
  items?: { title: string; time: string | null; type?: "appointment" | "task" }[];
  piecesToPrepare?: string[];
}

export const MAX_LATENESS_HOURS = 12;

const OPEN_PIECE = new Set(["a_obtenir", "a_verifier"]);

function apptInfo(a: Appointment, startsAt: string) {
  return { title: a.title, startsAt, location: a.location, allDay: a.allDay };
}

function piecesFor(a: Appointment, pieces: Piece[]): string[] {
  return pieces
    .filter((p) => OPEN_PIECE.has(p.status) && (p.appointmentId === a.id || (a.dossierId !== null && p.dossierId === a.dossierId)))
    .map((p) => p.label);
}

/** Rappels personnalisés qui tombent le jour local `day`, pour un élément daté au jour `refDate`. */
function customOnDay(
  reminders: CustomReminder[], refDate: string, day: string, s: Settings,
  base: Omit<ScheduledNotification, "key" | "kind" | "fireAt">, keyRef: string,
): ScheduledNotification[] {
  const out: ScheduledNotification[] = [];
  reminders.forEach((r, i) => {
    let fireAt: string | null = null;
    if (r.kind === "offset_days" && addDays(refDate, -r.days) === day) fireAt = atLocal(day, s.morningTime, s.timezone);
    if (r.kind === "at" && localDate(r.at, s.timezone) === day) fireAt = new Date(r.at).toISOString();
    if (fireAt) out.push({ ...base, kind: "perso", fireAt, key: `perso:${keyRef}:${i}:${fireAt}` });
  });
  return out;
}

/** Toutes les notifications planifiées pour le jour local `day`. */
export function scheduleForDay(snap: Snapshot, s: Settings, day: string): ScheduledNotification[] {
  const tz = s.timezone;
  const morning = atLocal(day, s.morningTime, tz);
  const evening = atLocal(day, s.eveningTime, tz);
  const tomorrow = addDays(day, 1);
  const in7 = addDays(day, 7);
  const out: ScheduledNotification[] = [];
  const digestItems: NonNullable<ScheduledNotification["items"]> = [];

  for (const a of snap.appointments) {
    for (const start of occurrencesBetween(a, day, day, tz)) {
      digestItems.push({ title: a.title, time: a.allDay ? null : localTime(start, tz), type: "appointment" });
    }
    for (const start of occurrencesBetween(a, tomorrow, tomorrow, tz)) {
      out.push({
        key: `veille:${a.id}:${start}`, kind: "veille", fireAt: evening, refType: "appointment", refId: a.id,
        appointment: apptInfo(a, start), piecesToPrepare: piecesFor(a, snap.pieces),
      });
    }
    if (a.important || a.dossierId) {
      for (const start of occurrencesBetween(a, in7, in7, tz)) {
        out.push({ key: `j7:${a.id}:${in7}`, kind: "j_moins_7", fireAt: morning, refType: "appointment", refId: a.id, appointment: apptInfo(a, start) });
      }
    }
    if (a.customReminders.length) {
      // Occurrences assez lointaines pour le plus grand « J-x » demandé (+ celles d'un rappel "at" daté de ce jour).
      const horizon = Math.max(0, ...a.customReminders.map((r) => (r.kind === "offset_days" ? r.days : 0)));
      for (const start of occurrencesBetween(a, day, addDays(day, horizon), tz)) {
        out.push(...customOnDay(a.customReminders.filter((r) => r.kind === "offset_days"), localDate(start, tz), day, s,
          { refType: "appointment", refId: a.id, appointment: apptInfo(a, start) }, `${a.id}:${start}`));
      }
      out.push(...customOnDay(a.customReminders.filter((r) => r.kind === "at"), day, day, s,
        { refType: "appointment", refId: a.id, appointment: apptInfo(a, a.startsAt) }, a.id));
    }
  }

  for (const t of snap.tasks) {
    if (t.status === "fait") continue;
    if (t.important && t.dueDate && t.dueDate <= day) digestItems.push({ title: t.title, time: null, type: "task" });
    if ((t.important || t.dossierId) && t.dueDate === in7) {
      out.push({ key: `j7:task:${t.id}:${in7}`, kind: "j_moins_7", fireAt: morning, refType: "task", refId: t.id, items: [{ title: t.title, time: null, type: "task" }] });
    }
    if (t.customReminders.length) {
      out.push(...customOnDay(t.customReminders, t.dueDate ?? day, day, s, { refType: "task", refId: t.id, items: [{ title: t.title, time: null }] }, t.id));
    }
  }

  for (const d of snap.dossiers) {
    if (d.stage === "cloture") continue;
    if (d.deadline === in7) {
      out.push({ key: `j7:${d.id}:${in7}`, kind: "j_moins_7", fireAt: morning, refType: "dossier", refId: d.id, items: [{ title: d.title, time: null }] });
    }
    if (d.followUpDate === day) {
      out.push({ key: `relance:${d.id}:${day}`, kind: "relance_dossier", fireAt: morning, refType: "dossier", refId: d.id, items: [{ title: d.title, time: null }] });
    }
  }

  if (digestItems.length) {
    out.push({ key: `digest:${day}`, kind: "digest_matin", fireAt: morning, refType: "digest", refId: day, items: digestItems });
  }
  return out.sort((x, y) => x.fireAt.localeCompare(y.fireAt));
}

/** Notifications à envoyer maintenant : échues, pas encore envoyées, en retard de moins de 12 h. */
export function dueNow(snap: Snapshot, s: Settings, nowUtc: string, alreadySent: Set<string>): ScheduledNotification[] {
  const now = new Date(nowUtc).getTime();
  const today = localDate(nowUtc, s.timezone);
  const all = [...scheduleForDay(snap, s, addDays(today, -1)), ...scheduleForDay(snap, s, today)];
  const seen = new Set<string>();
  return all
    .filter((n) => {
      const t = new Date(n.fireAt).getTime();
      if (t > now || now - t > MAX_LATENESS_HOURS * 3_600_000) return false;
      if (alreadySent.has(n.key) || seen.has(n.key)) return false;
      seen.add(n.key);
      return true;
    })
    .sort((x, y) => x.fireAt.localeCompare(y.fireAt));
}
