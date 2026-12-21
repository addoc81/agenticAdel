import Link from "next/link";
import { getAppData } from "@/lib/db/app-data";
import { shortDate } from "@/lib/format";
import { deleteTask, setTaskStatus } from "@/app/actions";
import { TaskForm } from "@/components/TaskForm";
import { ActionButton } from "@/components/RowActions";
import type { Task } from "@/lib/domain/types";

const TABS = [
  { k: "retard", label: "En retard" }, { k: "jour", label: "Aujourd'hui" }, { k: "venir", label: "À venir" }, { k: "faites", label: "Faites" },
] as const;

export default async function Taches({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const { vue = "jour" } = await searchParams;
  const { snapshot, today } = await getAppData();
  const open = snapshot.tasks.filter((t) => t.status !== "fait");
  const lists: Record<string, Task[]> = {
    retard: open.filter((t) => t.dueDate && t.dueDate < today),
    jour: open.filter((t) => t.dueDate === today),
    venir: open.filter((t) => !t.dueDate || t.dueDate > today),
    faites: snapshot.tasks.filter((t) => t.status === "fait"),
  };
  const list = (lists[vue] ?? lists.jour).sort((a, b) => (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9") || a.priority - b.priority);

  return (
    <div className="space-y-4">
      <h1 className="h1">Tâches</h1>
      <details className="card"><summary className="cursor-pointer font-semibold text-[#1d3557]">+ Nouvelle tâche</summary>
        <div className="mt-4"><TaskForm dossiers={snapshot.dossiers.map((d) => ({ id: d.id, title: d.title }))} /></div>
      </details>
      <nav className="flex gap-2 overflow-x-auto">
        {TABS.map((t) => (
          <Link key={t.k} href={`/taches?vue=${t.k}`}
            className={`whitespace-nowrap rounded-full px-3 py-1 text-sm ${vue === t.k ? "bg-[#1d3557] text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            {t.label} ({lists[t.k].length})
          </Link>
        ))}
      </nav>
      <section className="card">
        {list.length === 0 ? <p className="muted">Aucune tâche ici.</p> : (
          <ul className="divide-y divide-slate-100">
            {list.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-2">
                <ActionButton action={setTaskStatus.bind(null, t.id, t.status === "fait" ? "a_faire" : "fait")}
                  label={t.status === "fait" ? "↺" : "✓"} className="h-8 w-8 rounded-full border border-slate-300 text-sm hover:bg-emerald-50" />
                <span className={`flex-1 ${t.status === "fait" ? "text-slate-400 line-through" : ""}`}>
                  {t.title}{t.important && " ⭐"}
                  <span className="muted block">
                    {t.dueDate ? `Échéance ${shortDate(t.dueDate)}` : "Sans échéance"} · {["", "Priorité haute", "Priorité normale", "Priorité basse"][t.priority]}
                    {t.category ? ` · ${t.category}` : ""}
                  </span>
                </span>
                <ActionButton action={deleteTask.bind(null, t.id)} label="Supprimer" confirm="Supprimer cette tâche ?" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
