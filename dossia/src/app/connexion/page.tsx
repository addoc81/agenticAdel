"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { supabaseBrowser } from "@/lib/db/supabase-browser";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(params.get("erreur") === "lien" ? "Ce lien a expiré. Demandez-en un nouveau." : null);
  const [busy, setBusy] = useState(false);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setMessage("E-mail ou mot de passe incorrect.");
    router.replace("/");
    router.refresh();
  }

  async function forgot() {
    if (!email) return setMessage("Saisissez d'abord votre e-mail.");
    await supabaseBrowser().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/confirm` });
    setMessage("Si ce compte existe, un e-mail vient d'être envoyé.");
  }

  return (
    <form onSubmit={login} className="card w-full max-w-sm space-y-4">
      <label className="field">
        <span>E-mail</span>
        <input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">
        <span>Mot de passe</span>
        <input type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {message && <p className="text-sm text-amber-700">{message}</p>}
      <button className="btn-primary w-full" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
      <button type="button" onClick={forgot} className="w-full text-sm text-slate-500 underline">Mot de passe oublié</button>
    </form>
  );
}

export default function ConnexionPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-slate-50 p-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-[#1d3557]">Dossia</h1>
        <p className="mt-1 text-slate-600">Vos rendez-vous, tâches et démarches au même endroit.</p>
      </div>
      <Suspense>
        <LoginForm />
      </Suspense>
      <p className="max-w-sm text-center text-xs text-slate-500">Accès sur invitation uniquement.</p>
    </main>
  );
}
