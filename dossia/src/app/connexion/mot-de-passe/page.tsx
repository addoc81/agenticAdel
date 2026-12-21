"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/db/supabase-browser";

export default function NewPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 10) return setMessage("Choisissez au moins 10 caractères.");
    const { error } = await supabaseBrowser().auth.updateUser({ password });
    if (error) return setMessage("Le mot de passe n'a pas pu être enregistré. Recommencez depuis le lien reçu par e-mail.");
    router.replace("/");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <form onSubmit={save} className="card w-full max-w-sm space-y-4">
        <h1 className="text-xl font-semibold">Choisissez votre mot de passe</h1>
        <label className="field">
          <span>Nouveau mot de passe</span>
          <input type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {message && <p className="text-sm text-amber-700">{message}</p>}
        <button className="btn-primary w-full">Enregistrer</button>
      </form>
    </main>
  );
}
