import type { ReactNode } from "react";
import Link from "next/link";
import { BookOpenCheck, Search, Users } from "lucide-react";
import BrandLogo, { BrandName } from "@/components/BrandLogo";
import OrbitScene from "@/components/brand/OrbitScene";

/*
 * 16 Nov 2026: new design. The frame of the sign-in pages (log in, sign up,
 * forgot and reset password). On wide screens: the form at the left on paper,
 * and at the right a night sky with the orbit animation and what the site is
 * for. On phones the sky becomes a band above the form.
 *
 * 3 Dec 2026: everything fits in the first screen. The sky is exactly one
 * screen high and stays in place (the orbit picture takes the room that is
 * left after the headline and the three points); the form sits higher, so
 * Privacy and Terms are visible without scrolling. A long form (sign up)
 * scrolls on its own while the sky stays.
 */

const POINTS = [
  { icon: BookOpenCheck, text: "Share preprints, datasets, posters and questions" },
  { icon: Users, text: "Find collaborators and mentors in your field" },
  { icon: Search, text: "Search 250 million published works" },
];

export default function AuthShell({
  title,
  intro,
  children,
  wide = false,
}: {
  /** The page's h1 ("Log in"). */
  title: string;
  /** One line under the title. */
  intro?: ReactNode;
  children: ReactNode;
  /** A wider form column (the sign-up form has two fields per row). */
  wide?: boolean;
}) {
  // 3 Dec 2026: one screen high on computers (see the note above)
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start">
      {/* The form */}
      <main className="flex min-h-screen flex-col">
        {/* Phones and tablets: a band of night sky with the logo. */}
        <div className="night-sky relative overflow-hidden lg:hidden">
          <OrbitScene className="pointer-events-none absolute -right-28 -top-28 h-[340px] w-[340px]" />
          {/* Keeps the words readable where the rings pass behind them. */}
          <div aria-hidden="true" className="absolute inset-y-0 left-0 w-2/3 bg-gradient-to-r from-ink via-ink/85 to-transparent" />
          <div className="relative px-5 pb-7 pt-5 sm:px-8">
            <Link href="/" aria-label="AcademicOrbit home" className="inline-flex items-center gap-2.5">
              <BrandLogo size={32} tone="white" />
              <BrandName tone="white" className="text-xl leading-none" />
            </Link>
            <p className="mt-6 max-w-[13rem] font-serif text-2xl font-medium leading-tight tracking-tight text-white">
              Where research finds its <span className="serif-italic text-orbit-bright">orbit</span>.
            </p>
          </div>
        </div>

        {/* 3 Dec 2026: logo, form and footer a little closer together */}
        <div className="hidden px-10 pt-7 lg:block xl:px-16">
          <Link href="/" aria-label="AcademicOrbit home" className="inline-flex items-center gap-2.5">
            <BrandLogo size={34} />
            <BrandName className="text-[21px] leading-none" />
          </Link>
        </div>

        <div className="flex flex-1 items-start justify-center px-5 py-8 sm:px-8 lg:items-center lg:px-10 lg:py-6 xl:px-16">
          <div className={`w-full ${wide ? "max-w-xl" : "max-w-md"}`}>
            <h1 className="text-[2rem] font-semibold leading-tight text-foreground sm:text-4xl">{title}</h1>
            {intro && <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{intro}</p>}
            <div className="mt-7">{children}</div>
          </div>
        </div>

        <p className="px-5 pb-6 text-xs text-muted-foreground sm:px-8 lg:px-10 lg:pb-5 xl:px-16">
          <Link href="/privacy" className="hover:underline">Privacy</Link>
          <span aria-hidden="true"> · </span>
          <Link href="/terms" className="hover:underline">Terms</Link>
        </p>
      </main>

      {/* Wide screens: the night sky */}
      <aside
        aria-label="About AcademicOrbit"
        className="night-sky relative hidden overflow-hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col"
      >
        {/* 3 Dec 2026: the picture takes the height that is left (at most
            520 px), so the words below always fit on the screen */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center px-8 pt-8">
          <OrbitScene className="h-full max-h-[520px] w-auto max-w-full" />
        </div>
        {/* 3 Dec 2026: a slightly smaller headline */}
        <div className="relative px-12 pb-10 pt-2 xl:px-16">
          <p className="max-w-lg font-serif text-[2.4rem] font-medium leading-[1.05] tracking-tight text-white xl:text-[2.75rem]">
            Where research finds its <span className="serif-italic text-orbit-bright">orbit</span>.
          </p>
          <ul className="mt-5 space-y-2.5">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-[15px] text-slate-200">
                <Icon className="h-[18px] w-[18px] flex-shrink-0 text-orbit-bright" aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}

/* Shared looks of the fields and buttons on the sign-in pages. */
export const AUTH_LABEL = "mb-1.5 block text-sm font-medium text-foreground";
export const AUTH_INPUT =
  "w-full rounded-xl border border-slate-300 bg-card px-3.5 py-3 text-[15px] text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15";
export const AUTH_BUTTON =
  "w-full rounded-full bg-primary py-3 text-[15px] font-semibold text-white transition-colors hover:bg-brand-800 disabled:opacity-60";
export const AUTH_ERROR = "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700";
export const AUTH_LINK = "font-semibold text-primary hover:underline";
