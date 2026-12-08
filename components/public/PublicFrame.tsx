// Frame of the public pages anyone can read without an account: a member's page (/scholar/[id])
// and a public post (/post/[id]). Top bar with logo + sign-in buttons, page, footer.

import type { ReactNode } from "react";
import Link from "next/link";
import BrandLogo, { BrandName } from "@/components/BrandLogo";

/** children = the public page content (app/post/[id]/page.tsx or app/scholar/[id]/page.tsx). */
export default function PublicFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Top bar: logo, Log in, Sign up */}
      <header className="sticky top-0 z-40 border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-3 px-4 lg:px-6">
          <Link href="/" aria-label="AcademicOrbit home" className="flex flex-shrink-0 items-center gap-2.5">
            <BrandLogo size={32} />
            <BrandName className="hidden text-xl leading-none sm:block" />
          </Link>
          <nav aria-label="Account" className="ml-auto flex items-center gap-2">
            <Link href="/auth/login" className="rounded-full px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted">
              Log in
            </Link>
            <Link href="/auth/signup" className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800">
              Join free
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      {/* Footer */}
      <footer className="border-t border-border bg-card px-4 py-8 lg:px-6">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            <Link href="/" className="font-semibold text-foreground hover:underline">AcademicOrbit</Link>
            {" "}· the research collaboration platform for students, faculty and alumni
          </p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-1">
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
            <Link href="/terms" className="hover:text-foreground">Terms</Link>
            <Link href="/auth/signup" className="hover:text-foreground">Sign up</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

/** The "Join AcademicOrbit" box at the end of a public page. title/text/button come from that page. */
export function JoinBox({ title, text, actionHref, actionLabel }: { title: string; text: string; actionHref: string; actionLabel: string }) {
  return (
    // Join box
    <section aria-label="Join AcademicOrbit" className="night-sky overflow-hidden rounded-2xl px-6 py-8 sm:px-8">
      <h2 className="font-serif text-2xl font-medium leading-tight tracking-tight text-white sm:text-[1.75rem]">{title}</h2>
      <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-slate-300">{text}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href="/auth/signup" className="rounded-full bg-orbit px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-orbit-bright">
          Join free
        </Link>
        <Link href={actionHref} className="rounded-full border border-white/25 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10">
          {actionLabel}
        </Link>
      </div>
    </section>
  );
}
