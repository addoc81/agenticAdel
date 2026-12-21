import { getAppData } from "@/lib/db/app-data";
import { occurrencesBetween } from "@/lib/domain/recurrence";
import { addDays } from "@/lib/domain/time";
import { localDate, localTime, longDate, whenLabel } from "@/lib/format";
import { deleteAppointment } from "@/app/actions";
import { AppointmentForm } from "@/components/AppointmentForm";
import { ActionButton } from "@/components/RowActions";

export default async function Agenda({ searchParams }: { searchParams: Promise<{ modifier?: string }> }) {
  const { modifier } = await searchParams;
  const { snapshot, settings, today } = await getAppData();
  const tz = settings.timezone;
  const occ = snapshot.appointments
    .flatMap((a) => occurrencesBetween(a, today, addDays(today, 30), tz).map((startsAt) => ({ a, startsAt })))
    .sort((x, y) => x.startsAt.localeCompare(y.startsAt));
  const byDay = new Map<string, typeof occ>();
  for (const o of occ) {
    const d = localDate(o.startsAt, tz);
    byDay.set(d, [...(byDay.get(d) ?? []), o]);
  }
  const dossiers = snapshot.dossiers.map((d) => ({ id: d.id, title: d.title }));
  const editing = snapshot.appointments.find((a) => a.id === modifier);

  return (
    <div className="space-y-4">
      <h1 className="h1">Agenda</h1>
      <details className="card" open={!!editing}>
        <summary className="cursor-pointer font-semibold text-[#1d3557]">{editing ? `Modifier « ${editing.title} »` : "+ Nouveau rendez-vous"}</summary>
        <div className="mt-4">
          <AppointmentForm dossiers={dossiers} key={editing?.id ?? "new"} defaults={editing ? {
            id: editing.id, title: editing.title, date: localDate(editing.startsAt, tz), time: editing.allDay ? "" : localTime(editing.startsAt, tz),
            location: editing.location, contact: editing.contact, notes: editing.notes, space: editing.space, important: editing.important,
            recurrence: editing.recurrence?.freq ?? "none", until: editing.recurrence?.until ?? null, dossierId: editing.dossierId,
            reminderDays: editing.customReminders.flatMap((r) => (r.kind === "offset_days" ? [String(r.days)] : [])).join(", "),
          } : undefined} />
        </div>
      </details>

      {byDay.size === 0 && <p className="card muted">Aucun rendez-vous dans les 30 prochains jours.</p>}
      {[...byDay].map(([day, list]) => (
        <section key={day} className="card">
          <h2 className="h2 mb-2 first-letter:uppercase">{day === today ? "Aujourd'hui" : longDate(day)}</h2>
          <ul className="divide-y divide-slate-100">
            {list.map(({ a, startsAt }) => (
              <li key={a.id + startsAt} className="flex flex-wrap items-center gap-3 py-2">
                <span className="w-16 font-semibold text-[#1d3557]">{whenLabel(startsAt, a.allDay, tz)}</span>
                <span className="flex-1">
                  {a.title}{a.important && " ⭐"}{a.recurrence && " 🔁"}
                  {a.location && <span className="muted block">{a.location}</span>}
                </span>
                <span className="muted text-xs">{a.space === "pro" ? "Pro" : "Perso"}</span>
                <a href={`/agenda?modifier=${a.id}`} className="btn-secondary text-sm">Modifier</a>
                <ActionButton action={deleteAppointment.bind(null, a.id)} label="Supprimer"
                  confirm={a.recurrence ? "Supprimer ce rendez-vous et toutes ses répétitions ?" : "Supprimer ce rendez-vous ?"} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
