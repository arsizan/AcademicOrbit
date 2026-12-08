// Frame shared by the sign-in pages (log in, sign up, forgot and reset password):
// the form on the left, the night-sky panel with the orbit animation on the right.

import type { ReactNode } from "react";
import Link from "next/link";
import { BookOpenCheck, Search, Users } from "lucide-react";
import BrandLogo, { BrandName } from "@/components/BrandLogo";
import OrbitScene from "@/components/brand/OrbitScene";

/** The short points listed in the night-sky panel. */
const POINTS = [
  { icon: BookOpenCheck, text: "Share preprints, datasets, posters and questions" },
  { icon: Users, text: "Find collaborators and mentors in your field" },
  { icon: Search, text: "Search 250 million published works" },
];

/**
 * Draws the frame. title/intro/children come from each auth page (e.g. app/auth/login/page.tsx);
 * children is that page's form. wide = a wider form column (sign-up page).
 */
export default function AuthShell({
  title,
  intro,
  children,
  wide = false,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start">
      {/* Left side: logo, title and the page's form */}
      <main className="flex min-h-screen flex-col">
        <div className="night-sky relative overflow-hidden lg:hidden">
          <OrbitScene className="pointer-events-none absolute -right-28 -top-28 h-[340px] w-[340px]" />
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

      {/* Right side: night-sky panel with the orbit animation */}
      <aside
        aria-label="About AcademicOrbit"
        className="night-sky relative hidden overflow-hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col"
      >
        <div className="relative flex min-h-0 flex-1 items-center justify-center px-8 pt-8">
          <OrbitScene className="h-full max-h-[520px] w-auto max-w-full" />
        </div>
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

/** Shared style of the field labels on the auth pages. */
export const AUTH_LABEL = "mb-1.5 block text-sm font-medium text-foreground";
/** Shared style of the text fields on the auth pages (also used by PasswordInput). */
export const AUTH_INPUT =
  "w-full rounded-xl border border-slate-300 bg-card px-3.5 py-3 text-[15px] text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15";
/** Shared style of the main button on the auth pages. */
export const AUTH_BUTTON =
  "w-full rounded-full bg-primary py-3 text-[15px] font-semibold text-white transition-colors hover:bg-brand-800 disabled:opacity-60";
/** Shared style of the red error box on the auth pages. */
export const AUTH_ERROR = "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700";
/** Shared style of the links on the auth pages. */
export const AUTH_LINK = "font-semibold text-primary hover:underline";
