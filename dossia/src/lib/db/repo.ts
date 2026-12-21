import type { SupabaseClient } from "@supabase/supabase-js";
import type { Snapshot } from "@/lib/domain/reminders";
import {
  DEFAULT_SETTINGS, type Appointment, type CustomReminder, type Dossier, type Piece, type Recurrence, type Settings, type Task,
} from "@/lib/domain/types";

export interface AppointmentRow {
  id: string; title: string; starts_at: string; ends_at: string | null; all_day: boolean; location: string | null;
  contact: string | null; notes: string | null; space: string; important: boolean; recurrence: unknown;
  dossier_id: string | null; custom_reminders: unknown;
}
export interface TaskRow {
  id: string; title: string; due_date: string | null; priority: number; important: boolean; category: string | null;
  status: string; space: string; appointment_id: string | null; dossier_id: string | null; custom_reminders: unknown;
}
export interface DossierRow {
  id: string; title: string; type: string; stage: string; next_step: string | null; follow_up_date: string | null;
  deadline: string | null; space: string;
}
export interface PieceRow {
  id: string; dossier_id: string; label: string; status: string; source: string; quote: string | null; appointment_id: string | null;
}
export interface SettingsRow { timezone: string; morning_time: string; evening_time: string; notification_detail: boolean }

const iso = (v: string | null) => (v === null ? null : new Date(v.includes("T") ? v : v.replace(" ", "T").replace(/\+00$/, "Z")).toISOString());
const hhmm = (t: string) => t.slice(0, 5);

export const rowToAppointment = (r: AppointmentRow): Appointment => ({
  id: r.id, title: r.title, startsAt: iso(r.starts_at)!, endsAt: iso(r.ends_at), allDay: r.all_day, location: r.location,
  contact: r.contact, notes: r.notes, space: r.space as Appointment["space"], important: r.important,
  recurrence: (r.recurrence ?? null) as Recurrence, dossierId: r.dossier_id, customReminders: (r.custom_reminders ?? []) as CustomReminder[],
});
export const appointmentToRow = (a: Appointment): AppointmentRow => ({
  id: a.id, title: a.title, starts_at: a.startsAt, ends_at: a.endsAt, all_day: a.allDay, location: a.location, contact: a.contact,
  notes: a.notes, space: a.space, important: a.important, recurrence: a.recurrence, dossier_id: a.dossierId, custom_reminders: a.customReminders,
});

export const rowToTask = (r: TaskRow): Task => ({
  id: r.id, title: r.title, dueDate: r.due_date, priority: r.priority as Task["priority"], important: r.important, category: r.category,
  status: r.status as Task["status"], space: r.space as Task["space"], appointmentId: r.appointment_id, dossierId: r.dossier_id,
  customReminders: (r.custom_reminders ?? []) as CustomReminder[],
});
export const taskToRow = (t: Task): TaskRow => ({
  id: t.id, title: t.title, due_date: t.dueDate, priority: t.priority, important: t.important, category: t.category, status: t.status,
  space: t.space, appointment_id: t.appointmentId, dossier_id: t.dossierId, custom_reminders: t.customReminders,
});

export const rowToDossier = (r: DossierRow): Dossier => ({
  id: r.id, title: r.title, type: r.type as Dossier["type"], stage: r.stage as Dossier["stage"], nextStep: r.next_step,
  followUpDate: r.follow_up_date, deadline: r.deadline, space: r.space as Dossier["space"],
});
export const dossierToRow = (d: Dossier): DossierRow => ({
  id: d.id, title: d.title, type: d.type, stage: d.stage, next_step: d.nextStep, follow_up_date: d.followUpDate, deadline: d.deadline, space: d.space,
});

export const rowToPiece = (r: PieceRow): Piece => ({
  id: r.id, dossierId: r.dossier_id, label: r.label, status: r.status as Piece["status"], source: r.source as Piece["source"],
  quote: r.quote, appointmentId: r.appointment_id,
});
export const pieceToRow = (p: Piece): PieceRow => ({
  id: p.id, dossier_id: p.dossierId, label: p.label, status: p.status, source: p.source, quote: p.quote, appointment_id: p.appointmentId,
});

export const rowToSettings = (r: SettingsRow): Settings => ({
  timezone: r.timezone, morningTime: hhmm(r.morning_time), eveningTime: hhmm(r.evening_time), notificationDetail: r.notification_detail,
});
export const settingsToRow = (s: Settings): SettingsRow => ({
  timezone: s.timezone, morning_time: s.morningTime, evening_time: s.eveningTime, notification_detail: s.notificationDetail,
});

const APPT_COLS = "id,title,starts_at,ends_at,all_day,location,contact,notes,space,important,recurrence,dossier_id,custom_reminders";
const TASK_COLS = "id,title,due_date,priority,important,category,status,space,appointment_id,dossier_id,custom_reminders";
const DOSSIER_COLS = "id,title,type,stage,next_step,follow_up_date,deadline,space";
const PIECE_COLS = "id,dossier_id,label,status,source,quote,appointment_id";

/** Toutes les données d'un utilisateur (avec le client utilisateur, les règles d'accès filtrent déjà ; userId est explicite pour le client service). */
export async function loadSnapshot(sb: SupabaseClient, userId: string): Promise<Snapshot> {
  const [a, t, d, p] = await Promise.all([
    sb.from("appointments").select(APPT_COLS).eq("user_id", userId).order("starts_at"),
    sb.from("tasks").select(TASK_COLS).eq("user_id", userId),
    sb.from("dossiers").select(DOSSIER_COLS).eq("user_id", userId).order("created_at"),
    sb.from("pieces").select(PIECE_COLS).eq("user_id", userId).order("created_at"),
  ]);
  const err = a.error ?? t.error ?? d.error ?? p.error;
  if (err) throw new Error(`Lecture des données impossible : ${err.message}`);
  return {
    appointments: (a.data as AppointmentRow[]).map(rowToAppointment),
    tasks: (t.data as TaskRow[]).map(rowToTask),
    dossiers: (d.data as DossierRow[]).map(rowToDossier),
    pieces: (p.data as PieceRow[]).map(rowToPiece),
  };
}

export async function loadSettings(sb: SupabaseClient, userId: string): Promise<Settings> {
  const { data } = await sb.from("settings").select("timezone,morning_time,evening_time,notification_detail").eq("user_id", userId).maybeSingle();
  return data ? rowToSettings(data as SettingsRow) : DEFAULT_SETTINGS;
}
