"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/db/supabase-server";
import { loadSettings } from "@/lib/db/repo";
import { parseAppointmentForm, parseTaskForm } from "@/lib/domain/forms";
import { planImport, type ConfirmedImport } from "@/lib/domain/importPlan";
import { historyEntry, STAGE_LABELS } from "@/lib/domain/dossier";
import type { DossierStage, DossierType, PieceStatus } from "@/lib/domain/types";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

async function ctx() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/connexion");
  return { sb, userId: data.user.id };
}

const done = (path = "/"): ActionResult => {
  revalidatePath(path, "layout");
  return { ok: true };
};
const fail = (error = "L'enregistrement a échoué. Réessayez."): ActionResult => ({ ok: false, error });

async function addHistory(sb: Awaited<ReturnType<typeof supabaseServer>>, dossierId: string, kind: Parameters<typeof historyEntry>[0], detail: string) {
  const h = historyEntry(kind, detail, new Date().toISOString());
  await sb.from("dossier_history").insert({ dossier_id: dossierId, kind: h.kind, detail: h.detail, at: h.at });
}

/* ---------- Rendez-vous ---------- */

export async function saveAppointment(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { sb, userId } = await ctx();
  const settings = await loadSettings(sb, userId);
  const parsed = parseAppointmentForm(form, settings.timezone);
  if (!parsed.ok) return parsed;
  const id = form.get("id");
  const q = typeof id === "string" && id ? sb.from("appointments").update(parsed.value).eq("id", id) : sb.from("appointments").insert(parsed.value);
  const { error } = await q;
  return error ? fail() : done("/agenda");
}

export async function deleteAppointment(id: string): Promise<ActionResult> {
  const { sb } = await ctx();
  const { error } = await sb.from("appointments").delete().eq("id", id);
  return error ? fail() : done("/agenda");
}

/* ---------- Tâches ---------- */

export async function saveTask(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { sb } = await ctx();
  const parsed = parseTaskForm(form);
  if (!parsed.ok) return parsed;
  const id = form.get("id");
  const q = typeof id === "string" && id ? sb.from("tasks").update(parsed.value).eq("id", id) : sb.from("tasks").insert(parsed.value);
  const { error } = await q;
  return error ? fail() : done("/taches");
}

export async function setTaskStatus(id: string, status: "a_faire" | "en_cours" | "fait"): Promise<ActionResult> {
  const { sb } = await ctx();
  const { error } = await sb.from("tasks").update({ status }).eq("id", id);
  return error ? fail() : done("/taches");
}

export async function deleteTask(id: string): Promise<ActionResult> {
  const { sb } = await ctx();
  const { error } = await sb.from("tasks").delete().eq("id", id);
  return error ? fail() : done("/taches");
}

/* ---------- Dossiers ---------- */

const DOSSIER_TYPES: DossierType[] = ["titre_sejour", "passeport", "inscription", "assurance", "formation", "autre"];

export async function saveDossier(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { sb } = await ctx();
  const title = String(form.get("title") ?? "").trim();
  if (!title) return fail("Le titre est obligatoire.");
  const type = DOSSIER_TYPES.includes(form.get("type") as DossierType) ? (form.get("type") as DossierType) : "autre";
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(String(form.get(k) ?? "")) ? String(form.get(k)) : null);
  const row = {
    title, type, space: form.get("space") === "pro" ? "pro" : "perso",
    next_step: String(form.get("next_step") ?? "").trim() || null, follow_up_date: date("follow_up_date"), deadline: date("deadline"),
  };
  const id = form.get("id");
  if (typeof id === "string" && id) {
    const { error } = await sb.from("dossiers").update(row).eq("id", id);
    return error ? fail() : done(`/dossiers/${id}`);
  }
  const { data, error } = await sb.from("dossiers").insert(row).select("id").single();
  if (error || !data) return fail();
  await addHistory(sb, data.id, "creation", "Dossier créé");
  revalidatePath("/dossiers");
  return { ok: true, id: data.id };
}

export async function setDossierStage(id: string, stage: DossierStage): Promise<ActionResult> {
  const { sb } = await ctx();
  const { error } = await sb.from("dossiers").update({ stage }).eq("id", id);
  if (error) return fail();
  await addHistory(sb, id, "etape", `Étape : ${STAGE_LABELS[stage]}`);
  return done(`/dossiers/${id}`);
}

export async function deleteDossier(id: string): Promise<ActionResult> {
  const { sb } = await ctx();
  const { error } = await sb.from("dossiers").delete().eq("id", id);
  if (error) return fail();
  revalidatePath("/", "layout");
  redirect("/dossiers");
}

/* ---------- Pièces ---------- */

const PIECE_LABELS: Record<PieceStatus, string> = { a_obtenir: "à obtenir", recu: "reçue", a_verifier: "à vérifier", envoye: "envoyée", accepte: "acceptée" };

export async function addPiece(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { sb } = await ctx();
  const dossierId = String(form.get("dossier_id") ?? "");
  const label = String(form.get("label") ?? "").trim();
  if (!dossierId || !label) return fail("Indiquez le nom de la pièce.");
  const { error } = await sb.from("pieces").insert({ dossier_id: dossierId, label, source: "manuel", status: "a_obtenir" });
  if (error) return fail();
  await addHistory(sb, dossierId, "piece", `Pièce ajoutée : ${label}`);
  return done(`/dossiers/${dossierId}`);
}

export async function setPieceStatus(id: string, status: PieceStatus): Promise<ActionResult> {
  const { sb } = await ctx();
  const { data, error } = await sb.from("pieces").update({ status }).eq("id", id).select("dossier_id,label").single();
  if (error || !data) return fail();
  await addHistory(sb, data.dossier_id, "piece", `${data.label} : ${PIECE_LABELS[status]}`);
  return done(`/dossiers/${data.dossier_id}`);
}

export async function deletePiece(id: string): Promise<ActionResult> {
  const { sb } = await ctx();
  const { error } = await sb.from("pieces").delete().eq("id", id);
  return error ? fail() : done("/dossiers");
}

/* ---------- Import validé ---------- */

export async function confirmImport(documentId: string, confirmed: ConfirmedImport): Promise<ActionResult> {
  const { sb, userId } = await ctx();
  const settings = await loadSettings(sb, userId);
  const plan = planImport(confirmed, settings.timezone);
  if (!plan.ok) return plan;

  let dossierId = plan.dossierId;
  if (plan.newDossier) {
    const { data, error } = await sb.from("dossiers").insert(plan.newDossier).select("id").single();
    if (error || !data) return fail();
    dossierId = data.id;
    await addHistory(sb, data.id, "creation", "Dossier créé depuis un document");
  }

  let appointmentId: string | null = null;
  if (plan.appointment) {
    const { data, error } = await sb.from("appointments").insert({ ...plan.appointment, dossier_id: dossierId }).select("id").single();
    if (error || !data) return fail();
    appointmentId = data.id;
  }

  if (plan.pieces.length && dossierId) {
    const { error } = await sb.from("pieces").insert(plan.pieces.map((p) => ({ ...p, dossier_id: dossierId, appointment_id: appointmentId })));
    if (error) return fail();
  }
  if (plan.tasks.length) {
    const { error } = await sb.from("tasks").insert(plan.tasks.map((t) => ({ ...t, dossier_id: dossierId, appointment_id: appointmentId })));
    if (error) return fail();
  }

  await sb.from("documents").update({ dossier_id: dossierId, appointment_id: appointmentId }).eq("id", documentId);
  if (dossierId) await addHistory(sb, dossierId, "document", "Document importé et validé");
  revalidatePath("/", "layout");
  return { ok: true, id: dossierId ?? appointmentId ?? undefined };
}

/* ---------- Réglages, filtre, déconnexion ---------- */

export async function saveSettings(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { sb, userId } = await ctx();
  const time = (k: string, d: string) => (/^\d{2}:\d{2}$/.test(String(form.get(k) ?? "")) ? String(form.get(k)) : d);
  const tz = String(form.get("timezone") ?? "");
  const validTz = (() => { try { new Intl.DateTimeFormat("fr", { timeZone: tz }); return true; } catch { return false; } })();
  const row = {
    user_id: userId, timezone: validTz && tz ? tz : "America/Martinique",
    morning_time: time("morning_time", "07:00"), evening_time: time("evening_time", "19:00"),
    notification_detail: form.get("notification_detail") === "on",
  };
  const { error } = await sb.from("settings").upsert(row, { onConflict: "user_id" });
  return error ? fail() : done("/reglages");
}

export async function setSpaceFilter(space: "tout" | "perso" | "pro") {
  (await cookies()).set("espace", space, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/connexion");
}
