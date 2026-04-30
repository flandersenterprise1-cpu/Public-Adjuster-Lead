import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Empire Damage Radar",
  description: "Action platform for California public adjuster lead generation.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-empire-black text-neutral-100 antialiased">
        <header className="border-b border-empire-line bg-empire-ink">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded bg-empire-gold" aria-hidden />
              <div>
                <div className="font-display text-xl text-empire-gold">Empire Damage Radar</div>
                <div className="text-xs text-neutral-400">California PA Action Platform</div>
              </div>
            </div>
            <nav className="flex items-center gap-6 text-sm text-neutral-300">
              <a href="/" className="hover:text-empire-gold">Events</a>
              <a href="/map" className="hover:text-empire-gold">Map</a>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
