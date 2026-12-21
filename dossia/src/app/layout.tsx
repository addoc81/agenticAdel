import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dossia",
  description: "Vos rendez-vous, tâches et démarches administratives, au même endroit.",
};

export const viewport: Viewport = { themeColor: "#1d3557" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
