"use client";
import { useTransition } from "react";
import { setDossierStage } from "@/app/actions";
import { STAGES, STAGE_LABELS } from "@/lib/domain/dossier";
import type { DossierStage } from "@/lib/domain/types";

export function StageStepper({ dossierId, stage }: { dossierId: string; stage: DossierStage }) {
  const [pending, start] = useTransition();
  const current = STAGES.indexOf(stage);
  return (
    <ol className={`flex flex-wrap gap-2 ${pending ? "opacity-60" : ""}`}>
      {STAGES.map((s, i) => (
        <li key={s}>
          <button type="button" disabled={pending} onClick={() => start(async () => { await setDossierStage(dossierId, s); })}
            className={`rounded-full px-3 py-1 text-sm ring-1 ${i === current ? "bg-[#1d3557] text-white ring-[#1d3557]" : i < current ? "bg-[#e8eef6] text-[#1d3557] ring-[#e8eef6]" : "bg-white text-slate-500 ring-slate-200"}`}
            aria-current={i === current ? "step" : undefined}>
            {i + 1}. {STAGE_LABELS[s]}
          </button>
        </li>
      ))}
    </ol>
  );
}
