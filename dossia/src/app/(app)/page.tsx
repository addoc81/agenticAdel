import Link from "next/link";
import { getAppData } from "@/lib/db/app-data";
import { buildDashboard, search } from "@/lib/domain/dashboard";
import { STAGE_LABELS } from "@/lib/domain/dossier";
import { localDate, longDate, shortDate, whenLabel } from "@/lib/format";
import { Section } from "@/components/Section";

export default async function Accueil({ searchParams }: { searchParams: Promise<{ q?: string; horizon?: string }> }) {
  const { q, horizon } = await searchParams;
  const { snapshot, settings, today } = await getAppData();
  const tz = settings.timezone;
  const h = horizon === "30" ? 30 : 7;
  const d = buildDashboard(snapshot, today, tz, h);
  const results = q ? search(snapshot, q) : null;
  const hrefFor = (r: { type: string; id: string }) =>
    r.type === "appointment" ? "/agenda" : r.type === "task" ? "/taches" : r.type === "dossier" ? `/dossiers/${r.id}` :
    `/dossiers/${snapshot.pieces.find((p) => p.id === r.id)?.dossierId}`;

  return (
    <div className="space-y-4">
      <form action="/" className="flex gap-2">
        <input name="q" defaultValue={q} placeholder="Rechercher un rendez-vous, une tâche, un document…"
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2" aria-label="Recherche" />
        <button className="btn-secondary">Chercher</button>
      </form>

      {results && (
        <Section title={`Résultats pour « ${q} »`} count={results.length} empty="Aucun résultat.">
          <ul className="divide-y divide-slate-100">
            {results.map((r) => (
              <li key={`${r.type}-${r.id}`} className="py-2">
                <Link href={hrefFor(r)} className="hover:underline">{r.title}</Link>
                <span className="muted ml-2">{{ appointment: "Rendez-vous", task: "Tâche", dossier: "Dossier", piece: "Pièce" }[r.type]}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <h1 className="h1 first-letter:uppercase">{longDate(today)}</h1>

      <Section title="Aujourd'hui" count={d.today.appointments.length + d.today.tasks.length} empty="Rien de prévu aujourd'hui.">
        <ul className="space-y-2">
          {d.today.appointments.map((o) => (
            <li key={o.appointment.id + o.startsAt} className="flex gap-3">
              <span className="w-16 shrink-0 font-semibold text-[#1d3557]">{whenLabel(o.startsAt, o.appointment.allDay, tz)}</span>
              <span>{o.appointment.title}{o.appointment.location && <span className="muted"> — {o.appointment.location}</span>}</span>
            </li>
          ))}
          {d.today.tasks.map((t) => (
            <li key={t.id} className="flex gap-3"><span className="w-16 shrink-0">☐</span><span>{t.title}{t.important && " ⭐"}</span></li>
          ))}
        </ul>
      </Section>

      <Section title="À traiter" count={d.toHandle.overdueTasks.length + d.toHandle.missingPieces.length + d.toHandle.dossiersNeedingAction.length}
        empty="Tout est à jour 👍">
        <ul className="space-y-1 text-sm">
          {d.toHandle.overdueTasks.map((t) => (
            <li key={t.id}><Link href="/taches" className="text-red-700 hover:underline">En retard : {t.title} (prévu le {shortDate(t.dueDate!)})</Link></li>
          ))}
          {d.toHandle.dossiersNeedingAction.map((x) => (
            <li key={x.id}><Link href={`/dossiers/${x.id}`} className="hover:underline">Dossier « {x.title} » : {x.stage === "complement" ? "complément demandé" : x.followUpDate && x.followUpDate <= today ? "relance à faire" : "pièces manquantes"}</Link></li>
          ))}
          {d.toHandle.missingPieces.length > 0 && <li className="muted">{d.toHandle.missingPieces.length} pièce(s) à obtenir ou à vérifier</li>}
        </ul>
      </Section>

      <Section title={`À venir (${h} jours)`} count={d.upcoming.appointments.length + d.upcoming.tasks.length + d.upcoming.deadlines.length} empty="Rien à venir sur cette période.">
        <ul className="space-y-2 text-sm">
          {d.upcoming.appointments.map((o) => (
            <li key={o.appointment.id + o.startsAt}>
              <span className="font-medium">{longDate(localDate(o.startsAt, tz))} · {whenLabel(o.startsAt, o.appointment.allDay, tz)}</span> — {o.appointment.title}
            </li>
          ))}
          {d.upcoming.tasks.map((t) => <li key={t.id}>☐ {t.title} <span className="muted">avant le {shortDate(t.dueDate!)}</span></li>)}
          {d.upcoming.deadlines.map((x) => <li key={x.id}>⏳ Échéance « {x.title} » le {shortDate(x.deadline!)}</li>)}
        </ul>
      </Section>
      <div className="flex justify-end gap-2 text-sm">
        <Link href="/?horizon=7" className={h === 7 ? "font-semibold text-[#1d3557]" : "text-slate-500"}>7 jours</Link>
        <Link href="/?horizon=30" className={h === 30 ? "font-semibold text-[#1d3557]" : "text-slate-500"}>30 jours</Link>
      </div>

      <Section title="Dossiers actifs" count={d.activeDossiers.length} empty="Aucun dossier en cours.">
        <ul className="space-y-3">
          {d.activeDossiers.map((x) => (
            <li key={x.dossier.id}>
              <Link href={`/dossiers/${x.dossier.id}`} className="block rounded-lg p-2 hover:bg-slate-50">
                <div className="flex justify-between text-sm"><span className="font-medium">{x.dossier.title}</span><span className="muted">{STAGE_LABELS[x.dossier.stage]}</span></div>
                <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-[#1d3557]" style={{ width: `${x.progress}%` }} /></div>
                <div className="muted mt-1">{x.nextStep ? `Prochaine étape : ${x.nextStep}` : ""}{x.followUpDate ? ` · Relance le ${shortDate(x.followUpDate)}` : ""}</div>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
