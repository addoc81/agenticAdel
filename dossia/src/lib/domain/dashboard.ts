import type { Appointment, Dossier, Piece, Task } from "./types";
import type { Snapshot } from "./reminders";
import { addDays } from "./time";
import { occurrencesBetween } from "./recurrence";
import { dossierProgress } from "./dossier";

type Occ = { appointment: Appointment; startsAt: string };

export interface Dashboard {
  today: { appointments: Occ[]; tasks: Task[] };
  upcoming: { appointments: Occ[]; tasks: Task[]; deadlines: Dossier[] };
  toHandle: { overdueTasks: Task[]; missingPieces: Piece[]; dossiersNeedingAction: Dossier[] };
  activeDossiers: { dossier: Dossier; progress: number; nextStep: string | null; followUpDate: string | null }[];
}

const MISSING = new Set(["a_obtenir", "a_verifier"]);

function occurrences(s: Snapshot, from: string, to: string, tz: string): Occ[] {
  return s.appointments
    .flatMap((a) => occurrencesBetween(a, from, to, tz).map((startsAt) => ({ appointment: a, startsAt })))
    .sort((x, y) => x.startsAt.localeCompare(y.startsAt));
}

export function buildDashboard(s: Snapshot, today: string, tz: string, horizonDays: 7 | 30): Dashboard {
  const end = addDays(today, horizonDays);
  const open = s.tasks.filter((t) => t.status !== "fait");
  const byDue = (a: Task, b: Task) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || a.priority - b.priority;
  const active = s.dossiers.filter((d) => d.stage !== "cloture");
  const piecesOf = (d: Dossier) => s.pieces.filter((p) => p.dossierId === d.id);

  return {
    today: {
      appointments: occurrences(s, today, today, tz),
      tasks: open.filter((t) => t.dueDate === today).sort(byDue),
    },
    upcoming: {
      appointments: occurrences(s, addDays(today, 1), end, tz),
      tasks: open.filter((t) => t.dueDate !== null && t.dueDate > today && t.dueDate <= end).sort(byDue),
      deadlines: active.filter((d) => d.deadline !== null && d.deadline >= today && d.deadline <= end),
    },
    toHandle: {
      overdueTasks: open.filter((t) => t.dueDate !== null && t.dueDate < today).sort(byDue),
      missingPieces: s.pieces.filter((p) => MISSING.has(p.status) && active.some((d) => d.id === p.dossierId)),
      dossiersNeedingAction: active.filter((d) =>
        d.stage === "complement" ||
        (d.followUpDate !== null && d.followUpDate <= today) ||
        piecesOf(d).some((p) => MISSING.has(p.status))),
    },
    activeDossiers: active.map((d) => ({ dossier: d, progress: dossierProgress(d, s.pieces), nextStep: d.nextStep, followUpDate: d.followUpDate })),
  };
}

export const normalize = (x: string) => x.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function search(s: Snapshot, query: string): { type: "appointment" | "task" | "dossier" | "piece"; id: string; title: string }[] {
  const q = normalize(query.trim());
  if (!q) return [];
  const hit = (...fields: (string | null)[]) => fields.some((f) => f !== null && normalize(f).includes(q));
  return [
    ...s.appointments.filter((a) => hit(a.title, a.notes, a.location, a.contact)).map((a) => ({ type: "appointment" as const, id: a.id, title: a.title })),
    ...s.tasks.filter((t) => hit(t.title, t.category)).map((t) => ({ type: "task" as const, id: t.id, title: t.title })),
    ...s.dossiers.filter((d) => hit(d.title, d.nextStep)).map((d) => ({ type: "dossier" as const, id: d.id, title: d.title })),
    ...s.pieces.filter((p) => hit(p.label)).map((p) => ({ type: "piece" as const, id: p.id, title: p.label })),
  ];
}
