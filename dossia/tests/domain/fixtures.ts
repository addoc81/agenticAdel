import type { Appointment, Dossier, Piece, Task } from "@/lib/domain/types";
import type { Snapshot } from "@/lib/domain/reminders";

export const appt = (over: Partial<Appointment> = {}): Appointment => ({
  id: "a1", title: "Rendez-vous", startsAt: "2027-02-10T13:30:00.000Z", endsAt: null, allDay: false,
  location: null, contact: null, notes: null, space: "perso", important: false,
  recurrence: null, dossierId: null, customReminders: [], ...over,
});
export const task = (over: Partial<Task> = {}): Task => ({
  id: "t1", title: "Tâche", dueDate: null, priority: 2, important: false,
  category: null, status: "a_faire", space: "perso", appointmentId: null, dossierId: null, customReminders: [], ...over,
});
export const dossier = (over: Partial<Dossier> = {}): Dossier => ({
  id: "d1", title: "Dossier", type: "autre", stage: "preparation", nextStep: null, followUpDate: null, deadline: null, space: "perso", ...over,
});
export const piece = (over: Partial<Piece> = {}): Piece => ({
  id: "p1", dossierId: "d1", label: "Pièce", status: "a_obtenir", source: "manuel", quote: null, appointmentId: null, ...over,
});
export const snap = (over: Partial<Snapshot> = {}): Snapshot => ({ appointments: [], tasks: [], dossiers: [], pieces: [], ...over });
