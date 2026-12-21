"use client";
import { useTransition } from "react";

/** Petit bouton qui appelle une action serveur (supprimer, marquer fait…), avec confirmation facultative. */
export function ActionButton({ action, label, confirm: ask, className = "btn-danger" }: {
  action: () => Promise<unknown>; label: string; confirm?: string; className?: string;
}) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} className={className}
      onClick={() => { if (!ask || window.confirm(ask)) start(async () => { await action(); }); }}>
      {pending ? "…" : label}
    </button>
  );
}
