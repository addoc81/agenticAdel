"use client";
import { useTransition } from "react";
import { setSpaceFilter } from "@/app/actions";
import type { SpaceFilter as Space } from "@/lib/db/app-data";

export function SpaceFilter({ value }: { value: Space }) {
  const [pending, start] = useTransition();
  const opts: { v: Space; label: string }[] = [{ v: "tout", label: "Tout" }, { v: "perso", label: "Perso" }, { v: "pro", label: "Pro" }];
  return (
    <div className={`inline-flex rounded-full bg-slate-100 p-1 text-sm ${pending ? "opacity-60" : ""}`} role="group" aria-label="Espace">
      {opts.map((o) => (
        <button key={o.v} type="button" onClick={() => start(() => setSpaceFilter(o.v))}
          className={`rounded-full px-3 py-1 ${value === o.v ? "bg-white font-semibold text-[#1d3557] shadow-sm" : "text-slate-600"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
