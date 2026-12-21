"use client";
import { useEffect, useRef, useState } from "react";
import type { Drafts } from "@/lib/extraction/toDrafts";
import { ValidationForm } from "./ValidationForm";

type State = { step: "choose" } | { step: "loading" } | { step: "error"; message: string } | { step: "validate"; documentId: string; drafts: Drafts };

export function Importer({ dossiers, sharedDocumentId, sharedError }: { dossiers: { id: string; title: string }[]; sharedDocumentId?: string; sharedError?: string }) {
  const [state, setState] = useState<State>(sharedError ? { step: "error", message: sharedError } : { step: "choose" });
  const [drag, setDrag] = useState(false);
  const started = useRef(false);

  async function analyse(body: FormData | string) {
    setState({ step: "loading" });
    try {
      const res = await fetch("/api/extract", typeof body === "string"
        ? { method: "POST", headers: { "content-type": "application/json" }, body }
        : { method: "POST", body });
      const json = await res.json();
      if (!res.ok || !json.drafts) return setState({ step: "error", message: json.error ?? "L'analyse a échoué. Réessayez." });
      setState({ step: "validate", documentId: json.documentId, drafts: json.drafts });
    } catch {
      setState({ step: "error", message: "Pas de connexion. Vérifiez internet et réessayez." });
    }
  }

  function send(file: File | undefined) {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    analyse(fd);
  }

  useEffect(() => {
    if (sharedDocumentId && !started.current) {
      started.current = true;
      analyse(JSON.stringify({ documentId: sharedDocumentId }));
    }
  }, [sharedDocumentId]);

  if (state.step === "validate") return <ValidationForm documentId={state.documentId} drafts={state.drafts} dossiers={dossiers} />;
  if (state.step === "loading") return <div className="card flex items-center gap-3"><span className="h-5 w-5 animate-spin rounded-full border-2 border-[#1d3557] border-t-transparent" />Analyse en cours…</div>;

  return (
    <div className="space-y-4">
      {state.step === "error" && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.message}</p>}
      <label
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); send(e.dataTransfer.files[0]); }}
        className={`card flex cursor-pointer flex-col items-center gap-2 border-2 border-dashed py-10 text-center ${drag ? "border-[#1d3557] bg-[#e8eef6]" : ""}`}>
        <span className="text-4xl">📄</span>
        <span className="font-semibold">Glissez un PDF ou une photo ici</span>
        <span className="muted">ou cliquez pour choisir un fichier (PDF, JPEG, PNG — 20 Mo maximum)</span>
        <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
      </label>
      <label className="btn-primary flex cursor-pointer items-center justify-center gap-2 md:hidden">
        📷 Photographier un document
        <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
      </label>
      <p className="muted">Astuce Android : depuis WhatsApp, Gmail ou la Galerie, appuyez sur « Partager » puis « Dossia ».</p>
    </div>
  );
}
