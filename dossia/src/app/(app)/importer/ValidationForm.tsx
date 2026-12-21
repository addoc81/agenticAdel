"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmImport } from "@/app/actions";
import type { Drafts } from "@/lib/extraction/toDrafts";
import type { ConfirmedImport } from "@/lib/domain/importPlan";
import { SourceBadge } from "@/components/PieceRow";
import { DOSSIER_TYPE_LABELS } from "@/components/DossierForm";
import type { DossierType } from "@/lib/domain/types";

function Quote({ q }: { q?: string }) {
  return q ? <span className="badge-doc mt-1" title={`« ${q} »`}>🟢 Trouvé : « {q.length > 60 ? q.slice(0, 60) + "…" : q} »</span>
    : <span className="badge-sugg mt-1">🟡 Suggestion — à vérifier</span>;
}

export function ValidationForm({ documentId, drafts, dossiers }: { documentId: string; drafts: Drafts; dossiers: { id: string; title: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const a = drafts.appointment;
  const [appt, setAppt] = useState(a ? { title: a.title, date: a.date ?? "", time: a.time ?? "", location: a.location ?? "", notes: a.notes, important: true } : null);
  const [keepAppt, setKeepAppt] = useState(!!a);
  const [pieces, setPieces] = useState(drafts.pieces);
  const [tasks, setTasks] = useState(drafts.tasks);
  const [dossierMode, setDossierMode] = useState<string>(pieces.length ? "new" : "none");
  const [newDossier, setNewDossier] = useState({ title: a?.title ?? "", type: "autre" as DossierType });

  function submit() {
    setError(null);
    if (keepAppt && appt && !appt.date) return setError("Indiquez la date du rendez-vous avant de confirmer.");
    const confirmed: ConfirmedImport = {
      appointment: keepAppt && appt ? { title: appt.title, date: appt.date || null, time: appt.time || null, location: appt.location || null, notes: appt.notes, important: appt.important } : null,
      dossier: dossierMode === "none" ? { mode: "none" } : dossierMode === "new" ? { mode: "new", title: newDossier.title || "Nouveau dossier", type: newDossier.type } : { mode: "existing", id: dossierMode },
      pieces: pieces.filter((p) => p.checked).map(({ label, source, quote }) => ({ label, source, quote })),
      tasks: tasks.filter((t) => t.checked).map(({ title, dueDate, source }) => ({ title, dueDate, source })),
    };
    start(async () => {
      const r = await confirmImport(documentId, confirmed);
      if (!r.ok) return setError(r.error);
      router.push(dossierMode !== "none" && r.id ? `/dossiers/${r.id}` : "/");
    });
  }

  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-[#e8eef6] p-3 text-sm text-[#1d3557]">
        Vérifiez et corrigez avant de confirmer. <strong>🟢 Trouvé dans le document</strong> : écrit dans le document (extrait cité).
        {" "}<strong>🟡 Suggestion</strong> : déduit par l’IA, non coché par défaut, jamais une obligation.
      </p>
      {drafts.warnings.length > 0 && (
        <ul className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{drafts.warnings.map((w, i) => <li key={i}>⚠️ {w}</li>)}</ul>
      )}

      {appt && (
        <section className="card space-y-3">
          <label className="check text-base font-semibold"><input type="checkbox" checked={keepAppt} onChange={(e) => setKeepAppt(e.target.checked)} /> Créer le rendez-vous</label>
          {keepAppt && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="field sm:col-span-2"><span>Titre</span><input value={appt.title} onChange={(e) => setAppt({ ...appt, title: e.target.value })} /><Quote q={a!.fromDocument.title} /></label>
              <label className="field"><span>Date</span>
                <input type="date" value={appt.date} required onChange={(e) => setAppt({ ...appt, date: e.target.value })} className={!appt.date ? "!border-red-500" : ""} />
                {drafts.needsManualDate && !appt.date ? <span className="text-xs text-red-700">Date introuvable dans le document — à saisir</span> : <Quote q={a!.fromDocument.date} />}
              </label>
              <label className="field"><span>Heure</span><input type="time" value={appt.time} onChange={(e) => setAppt({ ...appt, time: e.target.value })} /><Quote q={a!.fromDocument.time} /></label>
              <label className="field sm:col-span-2"><span>Lieu</span><input value={appt.location} onChange={(e) => setAppt({ ...appt, location: e.target.value })} /><Quote q={a!.fromDocument.location} /></label>
              <label className="field sm:col-span-2"><span>Notes</span><textarea rows={3} value={appt.notes} onChange={(e) => setAppt({ ...appt, notes: e.target.value })} /></label>
              <label className="check sm:col-span-2"><input type="checkbox" checked={appt.important} onChange={(e) => setAppt({ ...appt, important: e.target.checked })} /> Important (rappel 7 jours avant)</label>
            </div>
          )}
        </section>
      )}

      {pieces.length > 0 && (
        <section className="card">
          <h2 className="h2 mb-2">Pièces à fournir</h2>
          <ul className="divide-y divide-slate-100">
            {pieces.map((p, i) => (
              <li key={i} className="flex items-start gap-3 py-2">
                <input type="checkbox" className="mt-1" checked={p.checked} aria-label={p.label}
                  onChange={(e) => setPieces(pieces.map((x, j) => (j === i ? { ...x, checked: e.target.checked } : x)))} />
                <span>{p.label}<span className="mt-1 block"><SourceBadge source={p.source} quote={p.quote} /></span>
                  {p.quote && <span className="muted block italic">« {p.quote} »</span>}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tasks.length > 0 && (
        <section className="card">
          <h2 className="h2 mb-2">Échéances → tâches</h2>
          <ul className="divide-y divide-slate-100">
            {tasks.map((t, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 py-2">
                <input type="checkbox" checked={t.checked} aria-label={t.title} onChange={(e) => setTasks(tasks.map((x, j) => (j === i ? { ...x, checked: e.target.checked } : x)))} />
                <span className="flex-1">{t.title} <SourceBadge source={t.source} quote={null} /></span>
                <input type="date" value={t.dueDate ?? ""} className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                  onChange={(e) => setTasks(tasks.map((x, j) => (j === i ? { ...x, dueDate: e.target.value || null } : x)))} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card grid gap-3 sm:grid-cols-2">
        <label className="field sm:col-span-2"><span>Classer dans un dossier</span>
          <select value={dossierMode} onChange={(e) => setDossierMode(e.target.value)}>
            <option value="none">Aucun dossier</option><option value="new">Nouveau dossier</option>
            {dossiers.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        </label>
        {dossierMode === "new" && (
          <>
            <label className="field"><span>Nom du dossier</span><input value={newDossier.title} onChange={(e) => setNewDossier({ ...newDossier, title: e.target.value })} /></label>
            <label className="field"><span>Type</span>
              <select value={newDossier.type} onChange={(e) => setNewDossier({ ...newDossier, type: e.target.value as DossierType })}>
                {Object.entries(DOSSIER_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          </>
        )}
        {dossierMode === "none" && pieces.some((p) => p.checked) && <p className="muted sm:col-span-2">Les pièces cochées seront rangées dans un dossier créé automatiquement.</p>}
      </section>

      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-primary" disabled={pending} onClick={submit}>{pending ? "Création…" : "Confirmer et créer"}</button>
        <button type="button" className="btn-secondary" disabled={pending} onClick={() => router.push("/")}>Annuler</button>
      </div>
    </div>
  );
}
