export type Space = "perso" | "pro";

export type Recurrence = {
  freq: "daily" | "weekly" | "monthly" | "yearly";
  interval: number;
  until: string | null; // YYYY-MM-DD (date locale incluse)
} | null;

export type CustomReminder =
  | { kind: "offset_days"; days: number }
  | { kind: "at"; at: string }; // ISO UTC

export interface Appointment {
  id: string;
  title: string;
  startsAt: string; // ISO UTC
  endsAt: string | null;
  allDay: boolean;
  location: string | null;
  contact: string | null;
  notes: string | null;
  space: Space;
  important: boolean;
  recurrence: Recurrence;
  dossierId: string | null;
  customReminders: CustomReminder[];
}

export type TaskStatus = "a_faire" | "en_cours" | "fait";

export interface Task {
  id: string;
  title: string;
  dueDate: string | null; // YYYY-MM-DD local
  priority: 1 | 2 | 3;
  important: boolean;
  category: string | null;
  status: TaskStatus;
  space: Space;
  appointmentId: string | null;
  dossierId: string | null;
  customReminders: CustomReminder[];
}

export type DossierStage = "preparation" | "depot" | "attente" | "complement" | "decision" | "cloture";
export type PieceStatus = "a_obtenir" | "recu" | "a_verifier" | "envoye" | "accepte";
export type DossierType = "titre_sejour" | "passeport" | "inscription" | "assurance" | "formation" | "autre";

export interface Piece {
  id: string;
  dossierId: string;
  label: string;
  status: PieceStatus;
  source: "document" | "suggestion" | "manuel";
  quote: string | null;
  appointmentId: string | null;
}

export interface Dossier {
  id: string;
  title: string;
  type: DossierType;
  stage: DossierStage;
  nextStep: string | null;
  followUpDate: string | null; // YYYY-MM-DD
  deadline: string | null; // YYYY-MM-DD
  space: Space;
}

export interface Settings {
  timezone: string;
  morningTime: string; // HH:mm
  eveningTime: string; // HH:mm
  notificationDetail: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  timezone: "America/Martinique",
  morningTime: "07:00",
  eveningTime: "19:00",
  notificationDetail: false,
};
