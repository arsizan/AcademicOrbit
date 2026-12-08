"use client";

// Landing page menu on phones: one button that opens the section links and the Log in / Sign up buttons.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

/** links = SECTION_LINKS from app/page.tsx (the landing page sections). */
export default function MobileMenu({ links }: { links: { label: string; href: string }[] }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // While the menu is open: Escape or a click outside closes it.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <div className="md:hidden">
      {/* Menu button (opens / closes the list) */}
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label={open ? "Close the menu" : "Open the menu"}
        aria-expanded={open}
        aria-controls="home-menu"
        className="flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
      >
        {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
      </button>

      {open && (
        <div
          ref={panelRef}
          id="home-menu"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setOpen(false);
          }}
          className="absolute inset-x-0 top-full border-b border-white/10 bg-ink px-4 pb-5 pt-2 shadow-2xl"
        >
          <div className="flex flex-col">
            {links.map((item) => (
              <a key={item.href} href={item.href} className="rounded-lg px-3 py-3 text-[15px] font-medium text-slate-200 hover:bg-white/10 hover:text-white">
                {item.label}
              </a>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Link href="/auth/login" className="rounded-full border border-white/25 py-2.5 text-center text-sm font-semibold text-white hover:bg-white/10">
              Log in
            </Link>
            <Link href="/auth/signup" className="rounded-full bg-orbit py-2.5 text-center text-sm font-semibold text-ink hover:bg-orbit-bright">
              Join free
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
