import { expect, test } from "vitest";
import { parseAppointmentForm, parseTaskForm } from "@/lib/domain/forms";

const fd = (o: Record<string, string>) => ({ get: (k: string) => (k in o ? o[k] : null) });
const TZ = "America/Martinique";

test("rendez-vous complet : heure locale, rappels J-3 et J-14, récurrence mensuelle", () => {
  const r = parseAppointmentForm(fd({
    title: " Préfecture ", date: "2027-02-10", time: "09:30", location: "FDF", space: "pro", important: "on",
    recurrence: "monthly", until: "2027-12-31", reminder_days: "3, 14, x", reminder_at: "2027-02-08T20:00",
  }), TZ);
  expect(r).toMatchObject({
    ok: true,
    value: {
      title: "Préfecture", starts_at: "2027-02-10T13:30:00.000Z", all_day: false, location: "FDF", space: "pro", important: true,
      recurrence: { freq: "monthly", interval: 1, until: "2027-12-31" },
      custom_reminders: [{ kind: "offset_days", days: 3 }, { kind: "offset_days", days: 14 }, { kind: "at", at: "2027-02-09T00:00:00.000Z" }],
    },
  });
});

test("journée entière si pas d'heure, pas de récurrence par défaut", () => {
  const r = parseAppointmentForm(fd({ title: "Congé", date: "2027-02-10" }), TZ);
  expect(r).toMatchObject({ ok: true, value: { all_day: true, recurrence: null, important: false, space: "perso", custom_reminders: [] } });
});

test("titre ou date manquants : message clair", () => {
  expect(parseAppointmentForm(fd({ date: "2027-02-10" }), TZ)).toEqual({ ok: false, error: "Le titre est obligatoire." });
  expect(parseAppointmentForm(fd({ title: "x" }), TZ)).toEqual({ ok: false, error: "La date est obligatoire." });
});

test("tâche : priorité bornée, importante, échéance facultative", () => {
  expect(parseTaskForm(fd({ title: "Photos", priority: "9", important: "on" }))).toMatchObject({
    ok: true, value: { title: "Photos", priority: 3, important: true, due_date: null, status: "a_faire" },
  });
});
