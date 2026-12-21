import Link from "next/link";
import { getAppData } from "@/lib/db/app-data";
import { dossierProgress, STAGE_LABELS } from "@/lib/domain/dossier";
import { shortDate } from "@/lib/format";
import { DossierForm, DOSSIER_TYPE_LABELS } from "@/components/DossierForm";

export default async function Dossiers() {
  const { snapshot } = await getAppData();
  const active = snapshot.dossiers.filter((d) => d.stage !== "cloture");
  const closed = snapshot.dossiers.filter((d) => d.stage === "cloture");
  const row = (d: (typeof active)[number]) => (
    <li key={d.id}>
      <Link href={`/dossiers/${d.id}`} className="block rounded-lg p-3 hover:bg-slate-50">
        <div className="flex justify-between gap-2"><span className="font-medium">{d.title}</span><span className="muted">{STAGE_LABELS[d.stage]}</span></div>
        <div className="mt-2 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-[#1d3557]" style={{ width: `${dossierProgress(d, snapshot.pieces)}%` }} /></div>
        <div className="muted mt-1">{DOSSIER_TYPE_LABELS[d.type]}{d.followUpDate ? ` · Relance ${shortDate(d.followUpDate)}` : ""}{d.deadline ? ` · Échéance ${shortDate(d.deadline)}` : ""}</div>
      </Link>
    </li>
  );
  return (
    <div className="space-y-4">
      <h1 className="h1">Dossiers</h1>
      <details className="card"><summary className="cursor-pointer font-semibold text-[#1d3557]">+ Nouveau dossier</summary><div className="mt-4"><DossierForm /></div></details>
      <section className="card"><h2 className="h2 mb-2">En cours</h2>{active.length ? <ul>{active.map(row)}</ul> : <p className="muted">Aucun dossier en cours.</p>}</section>
      {closed.length > 0 && <section className="card"><h2 className="h2 mb-2">Clôturés</h2><ul>{closed.map(row)}</ul></section>}
    </div>
  );
}
