import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const PUBLIC = ["/connexion", "/auth/confirm", "/api/cron", "/manifest.webmanifest", "/sw.js", "/icons"];

/** Rafraîchit la session et renvoie vers /connexion si personne n'est connecté. */
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    // Application non configurée : tout renvoie vers la page de connexion.
    return PUBLIC.some((p) => req.nextUrl.pathname.startsWith(p)) ? res : NextResponse.redirect(new URL("/connexion", req.url));
  }
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await sb.auth.getUser();
  const isPublic = PUBLIC.some((p) => req.nextUrl.pathname.startsWith(p));
  if (!data.user && !isPublic) {
    if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
    return NextResponse.redirect(new URL("/connexion", req.url));
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
