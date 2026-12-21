import { Suspense } from "react";
import { cookies } from "next/headers";
import { Nav, NavLinks } from "@/components/Nav";
import { SpaceFilter } from "@/components/SpaceFilter";

async function CurrentSpaceFilter() {
  const c = (await cookies()).get("espace")?.value;
  return <SpaceFilter value={c === "perso" || c === "pro" ? c : "tout"} />;
}

function PageLoading() {
  return <div className="card muted animate-pulse">Chargement…</div>;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen md:pl-56">
      <Suspense fallback={<NavLinks path={null} />}><Nav /></Suspense>
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur md:px-8">
        <span className="text-xl font-bold text-[#1d3557] md:hidden">Dossia</span>
        <span className="hidden md:block" />
        <Suspense fallback={<span className="h-8 w-40" />}><CurrentSpaceFilter /></Suspense>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-28 pt-4 md:px-8 md:pb-10">
        <Suspense fallback={<PageLoading />}>{children}</Suspense>
      </main>
    </div>
  );
}
