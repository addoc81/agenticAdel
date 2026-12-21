import { expect, test } from "vitest";
import {
  appointmentToRow, rowToAppointment, rowToTask, taskToRow, rowToDossier, dossierToRow, rowToPiece, pieceToRow,
  rowToSettings, settingsToRow, loadSettings, type AppointmentRow,
} from "@/lib/db/repo";
import { DEFAULT_SETTINGS } from "@/lib/domain/types";

const apptRow: AppointmentRow = {
  id: "a1", title: "Préfecture", starts_at: "2027-02-10T13:30:00.000Z", ends_at: null, all_day: false, location: "FDF", contact: null,
  notes: "n", space: "perso", important: true, recurrence: { freq: "weekly", interval: 2, until: null }, dossier_id: "d1",
  custom_reminders: [{ kind: "offset_days", days: 3 }],
};

test("aller-retour rendez-vous ligne ↔ domaine", () => {
  expect(appointmentToRow(rowToAppointment(apptRow))).toEqual(apptRow);
});

test("Postgres renvoie les dates avec +00:00 : normalisées en ISO", () => {
  expect(rowToAppointment({ ...apptRow, starts_at: "2027-02-10 13:30:00+00" }).startsAt).toBe("2027-02-10T13:30:00.000Z");
});

test("aller-retour tâche, dossier, pièce", () => {
  const t = { id: "t1", title: "x", due_date: "2027-02-01", priority: 1, important: false, category: null, status: "a_faire", space: "pro", appointment_id: null, dossier_id: null, custom_reminders: [] };
  expect(taskToRow(rowToTask(t))).toEqual(t);
  const d = { id: "d1", title: "x", type: "passeport", stage: "depot", next_step: null, follow_up_date: "2027-03-01", deadline: null, space: "perso" };
  expect(dossierToRow(rowToDossier(d))).toEqual(d);
  const p = { id: "p1", dossier_id: "d1", label: "x", status: "recu", source: "document", quote: "q", appointment_id: null };
  expect(pieceToRow(rowToPiece(p))).toEqual(p);
});

test("réglages : heure Postgres « 19:00:00 » → « 19:00 » et retour", () => {
  const s = rowToSettings({ timezone: "Europe/Paris", morning_time: "06:30:00", evening_time: "19:00:00", notification_detail: true });
  expect(s).toEqual({ timezone: "Europe/Paris", morningTime: "06:30", eveningTime: "19:00", notificationDetail: true });
  expect(settingsToRow(s)).toEqual({ timezone: "Europe/Paris", morning_time: "06:30", evening_time: "19:00", notification_detail: true });
});

test("pas encore de réglages : valeurs par défaut", async () => {
  const fake = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) };
  expect(await loadSettings(fake as never, "u1")).toEqual(DEFAULT_SETTINGS);
});
