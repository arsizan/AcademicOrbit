"use client";

// Scroll animation of the landing page: a section fades in when it scrolls into view.

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Wraps landing page sections (app/page.tsx). children = the section; delay = small wait in ms for
 * a staggered effect; direction = slide up or from the left; as = which HTML tag to render.
 */
export default function Reveal({
  children,
  delay = 0,
  className = "",
  direction = "up",
  as: Tag = "div",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  direction?: "up" | "left";
  as?: "div" | "li";
}) {
  const ref = useRef<HTMLDivElement & HTMLLIElement>(null);

  // Watches the element with IntersectionObserver and adds the "is-visible" class (globals.css) when it is seen.
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const show = () => node.classList.add("is-visible");

    if (typeof IntersectionObserver === "undefined") {
      show();
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          show();
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref}
      className={`${direction === "left" ? "reveal-left" : "reveal"} ${className}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </Tag>
  );
}
