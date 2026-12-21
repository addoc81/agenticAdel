"use client";
import { useActionState, useEffect, useRef } from "react";
import { saveAppointment, type ActionResult } from "@/app/actions";

export interface AppointmentDefaults {
  id?: string; title?: string; date?: string; time?: string; location?: string | null; contact?: string | null; notes?: string | null;
  space?: string; important?: boolean; recurrence?: string; until?: string | null; dossierId?: string | null; reminderDays?: string;
}

export function AppointmentForm({ defaults = {}, dossiers, onDone }: {
  defaults?: AppointmentDefaults; dossiers: { id: string; title: string }[]; onDone?: () => void;
}) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(saveAppointment, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) { if (!defaults.id) ref.current?.reset(); onDone?.(); }
  }, [state, defaults.id, onDone]);

  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-2">
      {defaults.id && <input type="hidden" name="id" value={defaults.id} />}
      <label className="field sm:col-span-2"><span>Titre</span><input name="title" required defaultValue={defaults.title} placeholder="Ex. Rendez-vous préfecture" /></label>
      <label className="field"><span>Date</span><input type="date" name="date" required defaultValue={defaults.date} /></label>
      <label className="field"><span>Heure (vide = journée entière)</span><input type="time" name="time" defaultValue={defaults.time} /></label>
      <label className="field"><span>Lieu</span><input name="location" defaultValue={defaults.location ?? ""} /></label>
      <label className="field"><span>Contact</span><input name="contact" defaultValue={defaults.contact ?? ""} /></label>
      <label className="field sm:col-span-2"><span>Notes</span><textarea name="notes" rows={2} defaultValue={defaults.notes ?? ""} /></label>
      <label className="field"><span>Espace</span>
        <select name="space" defaultValue={defaults.space ?? "perso"}><option value="perso">Perso</option><option value="pro">Pro</option></select>
      </label>
      <label className="field"><span>Dossier lié</span>
        <select name="dossier_id" defaultValue={defaults.dossierId ?? ""}>
          <option value="">Aucun</option>
          {dossiers.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
        </select>
      </label>
      <label className="field"><span>Répétition</span>
        <select name="recurrence" defaultValue={defaults.recurrence ?? "none"}>
          <option value="none">Aucune</option><option value="daily">Chaque jour</option><option value="weekly">Chaque semaine</option>
          <option value="monthly">Chaque mois</option><option value="yearly">Chaque année</option>
        </select>
      </label>
      <label className="field"><span>Jusqu’au (facultatif)</span><input type="date" name="until" defaultValue={defaults.until ?? ""} /></label>
      <label className="check sm:col-span-2"><input type="checkbox" name="important" defaultChecked={defaults.important} /> Important (rappel 7 jours avant)</label>
      <fieldset className="sm:col-span-2 grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
        <legend className="text-sm font-medium text-slate-700">Rappels en plus</legend>
        <p className="muted sm:col-span-2">Par défaut : la veille à 19 h et le matin même à 7 h (J-7 si important).</p>
        <label className="field"><span>Jours avant (ex. 3, 14)</span><input name="reminder_days" inputMode="numeric" defaultValue={defaults.reminderDays ?? ""} /></label>
        <label className="field"><span>Ou à une date précise</span><input type="datetime-local" name="reminder_at" /></label>
      </fieldset>
      {state && !state.ok && <p className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}
      <div className="sm:col-span-2"><button className="btn-primary" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</button></div>
    </form>
  );
}
