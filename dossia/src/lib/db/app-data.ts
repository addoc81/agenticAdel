import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase-server";
import { loadSettings, loadSnapshot } from "./repo";
import type { Snapshot } from "@/lib/domain/reminders";
import { localDate } from "@/lib/domain/time";

export type SpaceFilter = "tout" | "perso" | "pro";

/** Données de l'utilisateur connecté, filtrées selon l'espace choisi (Perso / Pro / Tout). */
export async function getAppData() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/connexion");
  const userId = data.user.id;
  const [full, settings] = await Promise.all([loadSnapshot(sb, userId), loadSettings(sb, userId)]);
  const c = (await cookies()).get("espace")?.value;
  const space: SpaceFilter = c === "perso" || c === "pro" ? c : "tout";
  const keep = <T extends { space: string }>(x: T) => space === "tout" || x.space === space;
  const dossiers = full.dossiers.filter(keep);
  const snapshot: Snapshot = {
    appointments: full.appointments.filter(keep),
    tasks: full.tasks.filter(keep),
    dossiers,
    pieces: full.pieces.filter((p) => dossiers.some((d) => d.id === p.dossierId)),
  };
  return { sb, userId, settings, snapshot, full, space, today: localDate(new Date().toISOString(), settings.timezone) };
}
