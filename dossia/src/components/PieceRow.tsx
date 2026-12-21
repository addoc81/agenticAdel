"use client";
import { useTransition } from "react";
import { deletePiece, setPieceStatus } from "@/app/actions";
import type { Piece, PieceStatus } from "@/lib/domain/types";

const STATUSES: { v: PieceStatus; label: string }[] = [
  { v: "a_obtenir", label: "À obtenir" }, { v: "recu", label: "Reçue" }, { v: "a_verifier", label: "À vérifier" },
  { v: "envoye", label: "Envoyée" }, { v: "accepte", label: "Acceptée" },
];

export function SourceBadge({ source, quote }: { source: Piece["source"]; quote: string | null }) {
  if (source === "document") return <span className="badge-doc" title={quote ? `« ${quote} »` : undefined}>🟢 Trouvé dans le document</span>;
  if (source === "suggestion") return <span className="badge-sugg">🟡 Suggestion — à vérifier</span>;
  return <span className="badge-man">Ajouté manuellement</span>;
}

export function PieceRow({ piece }: { piece: Piece }) {
  const [pending, start] = useTransition();
  return (
    <li className={`flex flex-wrap items-center gap-2 py-2 ${pending ? "opacity-60" : ""}`}>
      <span className="flex-1 min-w-40">
        {piece.label}
        <span className="mt-1 block"><SourceBadge source={piece.source} quote={piece.quote} /></span>
        {piece.source === "document" && piece.quote && <span className="muted mt-1 block italic">« {piece.quote} »</span>}
      </span>
      <select aria-label={`Statut de ${piece.label}`} value={piece.status} disabled={pending}
        onChange={(e) => start(async () => { await setPieceStatus(piece.id, e.target.value as PieceStatus); })}
        className="rounded-lg border border-slate-300 px-2 py-1 text-sm">
        {STATUSES.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
      </select>
      <button type="button" className="btn-danger" disabled={pending}
        onClick={() => window.confirm("Retirer cette pièce ?") && start(async () => { await deletePiece(piece.id); })}>Retirer</button>
    </li>
  );
}
