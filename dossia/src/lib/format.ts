import { localDate, localTime } from "@/lib/domain/time";

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** "mercredi 10 février" pour une date "YYYY-MM-DD". */
export function longDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${JOURS[wd]} ${d} ${MOIS[m - 1]}`;
}

/** "10/02" */
export const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

export function whenLabel(isoUtc: string, allDay: boolean, tz: string): string {
  return allDay ? "Journée" : localTime(isoUtc, tz);
}

export { localDate, localTime };
