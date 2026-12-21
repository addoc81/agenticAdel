import { expect, test } from "vitest";
import { parseAppointmentForm } from "@/lib/domain/forms";
import { planImport } from "@/lib/domain/importPlan";
import { occurrencesBetween } from "@/lib/domain/recurrence";
import { appt } from "./fixtures";

const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

test("journée entière créée à Paris : reste le 10/03 une fois revenu en Martinique", () => {
  const r = parseAppointmentForm(fd({ title: "Congrès", date: "2027-03-10" }), "Europe/Paris");
  if (!r.ok) throw new Error(r.error);
  const a = appt({ startsAt: r.value.starts_at, allDay: true });
  expect(occurrencesBetween(a, "2027-03-09", "2027-03-09", "America/Martinique")).toEqual([]);
  expect(occurrencesBetween(a, "2027-03-10", "2027-03-10", "America/Martinique")).toHaveLength(1);
  expect(occurrencesBetween(a, "2027-03-10", "2027-03-10", "Europe/Paris")).toHaveLength(1);
});

test("journée entière importée en Martinique : reste le 10/03 vue depuis Paris, y compris en récurrence", () => {
  const p = planImport({
    appointment: { title: "Garde", date: "2027-03-10", time: null, location: null, notes: null, important: false },
    pieces: [], tasks: [], dossier: { mode: "none" }, documentId: null,
  } as never, "America/Martinique");
  if (!p.ok) throw new Error(p.error);
  const a = appt({ startsAt: p.appointment!.starts_at, allDay: true, recurrence: { freq: "weekly", interval: 1, until: null } });
  expect(occurrencesBetween(a, "2027-03-17", "2027-03-17", "Europe/Paris")).toHaveLength(1);
  expect(occurrencesBetween(a, "2027-03-16", "2027-03-16", "Europe/Paris")).toEqual([]);
});
