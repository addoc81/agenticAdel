import { notFound } from "next/navigation";
import { getAppData } from "@/lib/db/app-data";
import { dossierProgress } from "@/lib/domain/dossier";
import { localDate, longDate, whenLabel } from "@/lib/format";
import { deleteDossier } from "@/app/actions";
import { BUCKET } from "@/lib/db/documents";
import { DossierForm } from "@/components/DossierForm";
import { PieceRow } from "@/components/PieceRow";
import { AddPieceForm } from "@/components/AddPieceForm";
import { StageStepper } from "@/components/StageStepper";
import { ActionButton } from "@/components/RowActions";

export default async function DossierDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb, full, settings } = await getAppData();
  const d = full.dossiers.find((x) => x.id === id);
  if (!d) notFound();
  const tz = settings.timezone;
  const pieces = full.pieces.filter((p) => p.dossierId === id);
  const appts = full.appointments.filter((a) => a.dossierId === id);
  const tasks = full.tasks.filter((t) => t.dossierId === id);
  const [{ data: docs }, { data: history }] = await Promise.all([
    sb.from("documents").select("id,file_name,storage_path,created_at").eq("dossier_id", id).order("created_at", { ascending: false }),
    sb.from("dossier_history").select("id,kind,detail,at").eq("dossier_id", id).order("at", { ascending: false }),
  ]);
  const links = await Promise.all((docs ?? []).map(async (doc) => ({
    ...doc, url: (await sb.storage.from(BUCKET).createSignedUrl(doc.storage_path, 600)).data?.signedUrl ?? null,
  })));

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <h1 className="h1">{d.title}</h1>
        <ActionButton action={deleteDossier.bind(null, d.id)} label="Supprimer" confirm="Supprimer ce dossier, ses pièces et son historique ?" />
      </div>
      <section className="card space-y-3">
        <div className="flex items-center justify-between"><h2 className="h2">Étape</h2><span className="muted">{dossierProgress(d, pieces)} %</span></div>
        <StageStepper dossierId={d.id} stage={d.stage} />
      </section>
      <section className="card">
        <h2 className="h2">Pièces</h2>
        {pieces.length ? <ul className="divide-y divide-slate-100">{pieces.map((p) => <PieceRow key={p.id} piece={p} />)}</ul> : <p className="muted mt-2">Aucune pièce pour l'instant.</p>}
        <AddPieceForm dossierId={d.id} />
      </section>
      {(appts.length > 0 || tasks.length > 0) && (
        <section className="card text-sm">
          <h2 className="h2 mb-2">Rendez-vous et tâches liés</h2>
          <ul className="space-y-1">
            {appts.map((a) => <li key={a.id}>📅 {longDate(localDate(a.startsAt, tz))} · {whenLabel(a.startsAt, a.allDay, tz)} — {a.title}</li>)}
            {tasks.map((t) => <li key={t.id}>{t.status === "fait" ? "✅" : "☐"} {t.title}</li>)}
          </ul>
        </section>
      )}
      <section className="card">
        <h2 className="h2 mb-2">Documents</h2>
        {links.length ? (
          <ul className="space-y-1 text-sm">{links.map((l) => <li key={l.id}>📄 {l.url ? <a href={l.url} target="_blank" rel="noreferrer" className="underline">{l.file_name}</a> : l.file_name}</li>)}</ul>
        ) : <p className="muted">Aucun document. Importez-en un depuis « Importer ».</p>}
      </section>
      <details className="card"><summary className="cursor-pointer font-semibold text-[#1d3557]">Modifier les informations</summary><div className="mt-4"><DossierForm dossier={d} /></div></details>
      <section className="card">
        <h2 className="h2 mb-2">Historique</h2>
        <ul className="space-y-1 text-sm">
          {(history ?? []).map((h) => <li key={h.id}><span className="muted">{localDate(h.at, tz).split("-").reverse().join("/")}</span> — {h.detail}</li>)}
        </ul>
      </section>
    </div>
  );
}
