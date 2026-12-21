"use client";
import { useActionState, useEffect, useRef } from "react";
import { addPiece, type ActionResult } from "@/app/actions";

export function AddPieceForm({ dossierId }: { dossierId: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(addPiece, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="mt-3 flex gap-2">
      <input type="hidden" name="dossier_id" value={dossierId} />
      <input name="label" required placeholder="Ajouter une pièce (ex. Justificatif de domicile)" className="flex-1 rounded-lg border border-slate-300 px-3 py-2" />
      <button className="btn-secondary" disabled={pending}>Ajouter</button>
      {state && !state.ok && <p className="text-sm text-red-700">{state.error}</p>}
    </form>
  );
}
