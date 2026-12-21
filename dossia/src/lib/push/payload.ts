import type { ScheduledNotification } from "@/lib/domain/reminders";
import type { Settings } from "@/lib/domain/types";
import { localDate, localTime } from "@/lib/domain/time";

export interface PushPayload { title: string; body: string; url: string; tag: string }

const ddmm = (isoUtc: string, tz: string) => {
  const d = localDate(isoUtc, tz);
  return `${d.slice(8, 10)}/${d.slice(5, 7)}`;
};

/**
 * Texte de la notification. Par défaut discret (lisible sur écran verrouillé) :
 * heure et lieu seulement, jamais de pièce ni de détail de démarche.
 */
export function toPayload(n: ScheduledNotification, s: Settings): PushPayload {
  const tz = s.timezone;
  const a = n.appointment;
  const place = a ? a.location ?? "Rendez-vous" : "";
  const hour = (iso: string) => (a?.allDay ? "Toute la journée" : localTime(iso, tz));
  const detailTitle = s.notificationDetail && a ? ` · ${a.title}` : "";
  const url = n.refType === "dossier" ? `/dossiers/${n.refId}` : n.refType === "digest" ? "/" : n.refType === "task" ? "/taches" : "/agenda";
  const base = { url, tag: n.key };

  switch (n.kind) {
    case "veille": {
      let body = `${hour(a!.startsAt)} — ${place}${detailTitle}`;
      if (s.notificationDetail && n.piecesToPrepare?.length) body += ` · À préparer : ${n.piecesToPrepare.join(", ")}`;
      return { title: "Rendez-vous demain", body, ...base };
    }
    case "digest_matin": {
      const items = n.items ?? [];
      const nAppt = items.filter((i) => i.type === "appointment").length;
      const nTask = items.length - nAppt;
      let body = `${nAppt} rendez-vous, ${nTask} tâche(s) importante(s)`;
      if (s.notificationDetail) body += ` · ${items.map((i) => (i.time ? `${i.time} ${i.title}` : i.title)).join(" · ")}`;
      return { title: "Votre journée", body, ...base };
    }
    case "j_moins_7": {
      const body = a ? `${ddmm(a.startsAt, tz)} — ${place}${detailTitle}` : s.notificationDetail ? `Échéance : ${n.items?.[0]?.title ?? ""}` : "Une échéance approche";
      return { title: "Dans 7 jours", body, ...base };
    }
    case "relance_dossier":
      return { title: "Relance à faire", body: s.notificationDetail ? `Dossier : ${n.items?.[0]?.title ?? ""}` : "Un dossier attend une action", ...base };
    case "perso": {
      const when = a ? (a.allDay ? ddmm(a.startsAt, tz) : `${ddmm(a.startsAt, tz)} ${localTime(a.startsAt, tz)}`) : "";
      const what = s.notificationDetail ? (a?.title ?? n.items?.[0]?.title ?? "") : "";
      return { title: "Rappel", body: [when, what].filter(Boolean).join(" · ") || "Vous avez un rappel", ...base };
    }
  }
}
