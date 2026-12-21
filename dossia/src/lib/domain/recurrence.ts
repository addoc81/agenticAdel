import type { Appointment } from "./types";
import { addDays, allDayInstant, atLocal, daysBetween, localDate, localTime } from "./time";

const pad = (n: number) => String(n).padStart(2, "0");

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1..12
}

/** Dates locales candidates de la n-ième occurrence (null si la date n'existe pas, ex. 31 février). */
function nthDate(first: string, freq: NonNullable<Appointment["recurrence"]>["freq"], step: number): string | null {
  const y = +first.slice(0, 4), m = +first.slice(5, 7), d = +first.slice(8, 10);
  if (freq === "daily") return addDays(first, step);
  if (freq === "weekly") return addDays(first, step * 7);
  const months = freq === "monthly" ? step : step * 12;
  const total = (y * 12 + (m - 1)) + months;
  const ny = Math.floor(total / 12), nm = (total % 12) + 1;
  if (d > daysInMonth(ny, nm)) return null;
  return `${ny}-${pad(nm)}-${pad(d)}`;
}

/** Instants UTC des occurrences dont la date locale est dans [fromDate, toDate]. */
export function occurrencesBetween(a: Appointment, fromDate: string, toDate: string, tz: string): string[] {
  // Journée entière : la date est celle du calendrier, pas un instant (sinon elle glisse quand on change de fuseau).
  const firstDate = a.allDay ? a.startsAt.slice(0, 10) : localDate(a.startsAt, tz);
  const time = localTime(a.startsAt, tz);
  const at = (d: string) => (a.allDay ? allDayInstant(d) : atLocal(d, time, tz));
  const inRange = (d: string) => d >= fromDate && d <= toDate;

  if (!a.recurrence) return inRange(firstDate) ? [a.startsAt] : [];

  const { freq, until } = a.recurrence;
  const interval = Math.max(1, a.recurrence.interval);
  const end = until && until < toDate ? until : toDate;
  if (firstDate > end) return [];

  // Premier pas utile : on saute directement près de fromDate pour les fréquences en jours.
  let k = 0;
  if ((freq === "daily" || freq === "weekly") && fromDate > firstDate) {
    const unit = freq === "daily" ? 1 : 7;
    k = Math.floor(daysBetween(firstDate, fromDate) / (unit * interval));
  }

  const out: string[] = [];
  for (let guard = 0; guard < 5000; guard++, k++) {
    const step = k * interval;
    const d = nthDate(firstDate, freq, step);
    if (d === null) continue;
    if (d > end) break;
    if (d >= fromDate) out.push(at(d));
  }
  return out;
}
