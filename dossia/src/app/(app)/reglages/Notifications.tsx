"use client";
import { useState } from "react";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export function Notifications({ vapidPublicKey }: { vapidPublicKey: string }) {
  const [msg, setMsg] = useState<string | null>(null);

  async function enable() {
    setMsg(null);
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      return setMsg("Ce navigateur ne gère pas les notifications. Sur Android, utilisez Chrome et installez Dossia sur l'écran d'accueil.");
    }
    if (!vapidPublicKey) return setMsg("Les notifications ne sont pas encore configurées sur le serveur (clé VAPID manquante).");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return setMsg("Autorisation refusée. Vous pouvez la réactiver dans les réglages du navigateur.");
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) }));
    const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
    setMsg(res.ok ? "✅ Notifications activées sur cet appareil." : (await res.json()).error ?? "Échec de l'activation.");
  }

  async function test() {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || Notification.permission !== "granted") return setMsg("Activez d'abord les notifications.");
    await reg.showNotification("Dossia", { body: "Ceci est une notification de test.", icon: "/icons/icon-192.png", tag: "test" });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={enable}>Activer les notifications sur cet appareil</button>
        <button type="button" className="btn-secondary" onClick={test}>Envoyer une notification de test</button>
      </div>
      {msg && <p className="text-sm">{msg}</p>}
    </div>
  );
}
