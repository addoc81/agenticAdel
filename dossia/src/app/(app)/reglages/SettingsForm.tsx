"use client";
import { useActionState } from "react";
import { saveSettings, type ActionResult } from "@/app/actions";
import type { Settings } from "@/lib/domain/types";

const ZONES = ["America/Martinique", "America/Guadeloupe", "America/Cayenne", "Indian/Reunion", "Europe/Paris", "Africa/Algiers", "Africa/Casablanca", "Africa/Tunis"];

export function SettingsForm({ settings }: { settings: Settings }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(saveSettings, null);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <label className="field sm:col-span-2"><span>Fuseau horaire</span>
        <select name="timezone" defaultValue={settings.timezone}>{ZONES.map((z) => <option key={z} value={z}>{z.replace("_", " ")}</option>)}</select>
      </label>
      <label className="field"><span>Résumé du matin</span><input type="time" name="morning_time" defaultValue={settings.morningTime} /></label>
      <label className="field"><span>Rappel de la veille</span><input type="time" name="evening_time" defaultValue={settings.eveningTime} /></label>
      <label className="check sm:col-span-2 items-start">
        <input type="checkbox" name="notification_detail" defaultChecked={settings.notificationDetail} className="mt-1" />
        <span>Afficher le détail dans les notifications<span className="muted block">Désactivé : l’écran verrouillé n’affiche que l’heure et le lieu (« RDV demain 9 h 30 — Préfecture »). Activé : titre et pièces à préparer visibles.</span></span>
      </label>
      {state?.ok && <p className="text-sm text-emerald-700 sm:col-span-2">Réglages enregistrés.</p>}
      {state && !state.ok && <p className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}
      <div className="sm:col-span-2"><button className="btn-primary" disabled={pending}>Enregistrer</button></div>
    </form>
  );
}
