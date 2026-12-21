export interface PushTarget { id: string; endpoint: string; p256dh: string; auth: string }

export type Sender = (t: PushTarget, body: string) => Promise<void>;

/** Envoie à tous les appareils ; un appareil désabonné (404/410) est signalé pour suppression, sans bloquer les autres. */
export async function sendToAll(targets: PushTarget[], payload: object, sender: Sender): Promise<{ sent: number; expiredIds: string[] }> {
  const body = JSON.stringify(payload);
  let sent = 0;
  const expiredIds: string[] = [];
  await Promise.all(
    targets.map(async (t) => {
      try {
        await sender(t, body);
        sent++;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) expiredIds.push(t.id);
        else console.error("Notification non envoyée", code ?? err);
      }
    }),
  );
  return { sent, expiredIds: expiredIds.sort() };
}

/** Envoi réel via le protocole Web Push (clés VAPID). */
export async function webPushSender(): Promise<Sender> {
  const webpush = (await import("web-push")).default;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  return async (t, body) => {
    await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, body, { TTL: 12 * 3600 });
  };
}
