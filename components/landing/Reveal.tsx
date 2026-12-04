"use client";

import { useEffect, useRef, type ReactNode } from "react";

/*
 * 3 Dec 2026: the home page's sections float in as they are scrolled to, as
 * they did before the redesign (the same IntersectionObserver and the same
 * .reveal classes in globals.css). Without JavaScript, or for people who ask
 * their device for less motion, everything is simply shown (globals.css).
 */
export default function Reveal({
  children,
  delay = 0,
  className = "",
  direction = "up",
  as: Tag = "div",
}: {
  children: ReactNode;
  /** Milliseconds, to let items of one row arrive one after another. */
  delay?: number;
  className?: string;
  direction?: "up" | "left";
  as?: "div" | "li";
}) {
  const ref = useRef<HTMLDivElement & HTMLLIElement>(null);

  // The class is added to the element itself: nothing else on the page needs
  // to know, so nothing re-renders.
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const show = () => node.classList.add("is-visible");

    // Very old browsers: show at once rather than never.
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
