import { TZDate } from "@date-fns/tz";

const pad = (n: number) => String(n).padStart(2, "0");

/** Date locale "YYYY-MM-DD" d'un instant UTC dans le fuseau donné. */
export function localDate(isoUtc: string, tz: string): string {
  const d = new TZDate(new Date(isoUtc).getTime(), tz);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Heure locale "HH:mm" d'un instant UTC dans le fuseau donné. */
export function localTime(isoUtc: string, tz: string): string {
  const d = new TZDate(new Date(isoUtc).getTime(), tz);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Instant UTC (ISO) correspondant à une date et une heure locales. */
export function atLocal(date: string, hhmm: string, tz: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = hhmm.split(":").map(Number);
  return new Date(new TZDate(y, m - 1, d, h, min, 0, tz).getTime()).toISOString();
}

/** Ajoute n jours à une date "YYYY-MM-DD" (calendrier, sans fuseau). */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Nombre de jours de a vers b (b - a). */
export function daysBetween(a: string, b: string): number {
  const ta = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const tb = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((tb - ta) / 86_400_000);
}
