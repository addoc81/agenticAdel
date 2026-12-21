"use client";
import { useState } from "react";
import { signOut } from "@/app/actions";

/** Se déconnecter retire aussi cet appareil des rappels : un téléphone prêté ou partagé ne reçoit plus rien de ce compte. */
export function SignOutButton() {
  const [pending, setPending] = useState(false);
  async function leave() {
    setPending(true);
    try {
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
    } catch {
      /* hors ligne : la déconnexion se fait quand même */
    }
    await signOut();
  }
  return <button type="button" className="btn-secondary" disabled={pending} onClick={leave}>{pending ? "Déconnexion…" : "Se déconnecter"}</button>;
}
