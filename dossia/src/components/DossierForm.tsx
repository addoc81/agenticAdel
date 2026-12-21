"use client";
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveDossier, type ActionResult } from "@/app/actions";
import type { Dossier } from "@/lib/domain/types";

export const DOSSIER_TYPE_LABELS = {
  titre_sejour: "Titre de séjour", passeport: "Passeport", inscription: "Inscription", assurance: "Assurance", formation: "Formation", autre: "Autre",
} as const;

export function DossierForm({ dossier }: { dossier?: Dossier }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(saveDossier, null);
  useEffect(() => {
    if (state?.ok && state.id && !dossier) router.push(`/dossiers/${state.id}`);
  }, [state, dossier, router]);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      {dossier && <input type="hidden" name="id" value={dossier.id} />}
      <label className="field sm:col-span-2"><span>Titre</span><input name="title" required defaultValue={dossier?.title} placeholder="Ex. Renouvellement titre de séjour 2027" /></label>
      <label className="field"><span>Type</span>
        <select name="type" defaultValue={dossier?.type ?? "autre"}>
          {Object.entries(DOSSIER_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="field"><span>Espace</span>
        <select name="space" defaultValue={dossier?.space ?? "perso"}><option value="perso">Perso</option><option value="pro">Pro</option></select>
      </label>
      <label className="field sm:col-span-2"><span>Prochaine étape</span><input name="next_step" defaultValue={dossier?.nextStep ?? ""} /></label>
      <label className="field"><span>Date de relance</span><input type="date" name="follow_up_date" defaultValue={dossier?.followUpDate ?? ""} /></label>
      <label className="field"><span>Échéance</span><input type="date" name="deadline" defaultValue={dossier?.deadline ?? ""} /></label>
      {state && !state.ok && <p className="text-sm text-red-700 sm:col-span-2">{state.error}</p>}
      {state?.ok && dossier && <p className="text-sm text-emerald-700 sm:col-span-2">Enregistré.</p>}
      <div className="sm:col-span-2"><button className="btn-primary" disabled={pending}>{pending ? "Enregistrement…" : dossier ? "Enregistrer" : "Créer le dossier"}</button></div>
    </form>
  );
}
