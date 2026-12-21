"use client";
import { useActionState, useEffect, useRef } from "react";
import { saveTask, type ActionResult } from "@/app/actions";

export function TaskForm({ dossiers }: { dossiers: { id: string; title: string }[] }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(saveTask, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-2">
      <label className="field sm:col-span-2"><span>Tâche</span><input name="title" required placeholder="Ex. Faire les photos d'identité" /></label>
      <label className="field"><span>Échéance</span><input type="date" name="due_date" /></label>
      <label className="field"><span>Priorité</span>
        <select name="priority" defaultValue="2"><option value="1">Haute</option><option value="2">Normale</option><option value="3">Basse</option></select>
      </label>
      <label className="field"><span>Catégorie</span><input name="category" placeholder="Ex. Administratif" /></label>
      <label className="field"><span>Espace</span><select name="space"><option value="perso">Perso</option><option value="pro">Pro</option></select></label>
      <label className="field sm:col-span-2"><span>Dossier lié</span>
        <select name="dossier_id"><option value="">Aucun</option>{dossiers.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select>
      </label>
      <label className="check sm:col-span-2"><input type="checkbox" name="important" /> Importante (dans le résumé du matin jusqu’à ce qu’elle soit faite)</label>
      {state && !state.ok && <p className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}
      <div className="sm:col-span-2"><button className="btn-primary" disabled={pending}>{pending ? "Ajout…" : "Ajouter la tâche"}</button></div>
    </form>
  );
}
