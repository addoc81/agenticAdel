import { cookies } from "next/headers";
import { Nav } from "@/components/Nav";
import { SpaceFilter } from "@/components/SpaceFilter";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const c = (await cookies()).get("espace")?.value;
  const space = c === "perso" || c === "pro" ? c : "tout";
  return (
    <div className="min-h-screen md:pl-56">
      <Nav />
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur md:px-8">
        <span className="text-xl font-bold text-[#1d3557] md:hidden">Dossia</span>
        <span className="hidden md:block" />
        <SpaceFilter value={space} />
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-28 pt-4 md:px-8 md:pb-10">{children}</main>
    </div>
  );
}
