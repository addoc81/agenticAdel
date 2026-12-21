"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Accueil", icon: "🏠" },
  { href: "/agenda", label: "Agenda", icon: "📅" },
  { href: "/taches", label: "Tâches", icon: "✅" },
  { href: "/dossiers", label: "Dossiers", icon: "📁" },
  { href: "/importer", label: "Importer", icon: "📄" },
  { href: "/reglages", label: "Réglages", icon: "⚙️" },
];

export function Nav() {
  const path = usePathname();
  return <NavLinks path={path} />;
}

/** Liens de navigation ; `path` null = aucun lien mis en avant (affichage pendant le chargement). */
export function NavLinks({ path }: { path: string | null }) {
  const active = (href: string) => path !== null && (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <>
      {/* Ordinateur : barre latérale */}
      <nav className="fixed inset-y-0 left-0 hidden w-56 flex-col gap-1 border-r border-slate-200 bg-white p-4 md:flex">
        <div className="mb-6 px-2 text-2xl font-bold text-[#1d3557]">Dossia</div>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href}
            className={`rounded-lg px-3 py-2 text-sm font-medium ${active(l.href) ? "bg-[#e8eef6] text-[#1d3557]" : "text-slate-600 hover:bg-slate-50"}`}>
            <span className="mr-2">{l.icon}</span>{l.label}
          </Link>
        ))}
      </nav>
      {/* Téléphone : barre en bas */}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href}
            className={`flex flex-col items-center py-2 text-[11px] ${active(l.href) ? "font-semibold text-[#1d3557]" : "text-slate-500"}`}>
            <span className="text-lg leading-none">{l.icon}</span>{l.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
