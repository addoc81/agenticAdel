import { getAppData } from "@/lib/db/app-data";
import { signOut } from "@/app/actions";
import { SettingsForm } from "./SettingsForm";
import { Notifications } from "./Notifications";

export default async function Reglages() {
  const { settings } = await getAppData();
  return (
    <div className="space-y-4">
      <h1 className="h1">Réglages</h1>
      <section className="card space-y-3"><h2 className="h2">Rappels</h2><SettingsForm settings={settings} /></section>
      <section className="card space-y-3">
        <h2 className="h2">Notifications sur ce téléphone</h2>
        <p className="muted">Sur Android : ouvrez Dossia dans Chrome, menu ⋮ → « Ajouter à l'écran d'accueil », puis activez ici.</p>
        <Notifications vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? ""} />
      </section>
      <form action={signOut}><button className="btn-secondary">Se déconnecter</button></form>
    </div>
  );
}
